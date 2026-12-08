import { createHash, randomBytes } from "node:crypto"
import { createServer } from "node:http"
import { createRemoteJWKSet, jwtVerify } from "jose"

const { PUBLIC_ORIGIN, CASDOOR_ORIGIN, CASDOOR_ISSUER, CASDOOR_CLIENT_ID, CASDOOR_CLIENT_SECRET } = process.env
if (![PUBLIC_ORIGIN, CASDOOR_ORIGIN, CASDOOR_ISSUER, CASDOOR_CLIENT_ID, CASDOOR_CLIENT_SECRET].every(Boolean)) {
  throw Error("Set the example server environment using .env.example")
}
const origin = new URL(PUBLIC_ORIGIN).origin
const identity = new URL("/identity/", origin)
const upstream = new URL("/identity/", CASDOOR_ORIGIN)
const expires = 600
const sessionSeconds = 28800
const flows = new Map()
const sessions = new Map()
const secure = new URL(origin).protocol === "https:"
let metadata

/** 示例使用专用的 Casdoor 后端，并核对其 OIDC 声明。 */
async function discovery() {
  if (!metadata) {
    const response = await requestCasdoor(".well-known/openid-configuration").then((res) => res.json())
    if (response.issuer !== CASDOOR_ISSUER) throw Error("Unexpected OIDC issuer")
    const endpoint = new URL(response.jwks_uri)
    if (!endpoint.href.startsWith(CASDOOR_ISSUER + "/")) throw Error("Unexpected keys endpoint")
    const jwks = createRemoteJWKSet(new URL(endpoint.pathname, upstream))
    metadata = { ...response, jwks }
  }
  return metadata
}

/** 把 Casdoor 原路径与服务器来源分开，限制调用目标及转发选项。 */
function requestCasdoor(path, options) {
  return fetch(new URL(path, upstream), { ...options, redirect: "error", signal: AbortSignal.timeout(8000) })
}

function cookie(req, name) {
  const entries = (req.headers.cookie ?? "").split(";").map((value) => value.trim()).filter((value) => value.startsWith(name + "="))
  return entries.length === 1 ? entries[0].slice(name.length + 1) : undefined
}

function setCookie(res, name, value, ttl) {
  res.appendHeader("Set-Cookie", `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ttl}${secure ? "; Secure" : ""}`)
}

function reply(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" })
  res.end(JSON.stringify(data))
}

const random = () => randomBytes(32).toString("base64url")
const future = (seconds) => Date.now() + seconds * 1000
const redirectUri = origin + "/host/callback"

/** 示例保存短期单次授权，与发起时的浏览器绑定。 */
async function start(req, res) {
  if (req.headers.origin !== origin) return reply(res, 403, { error: "origin" })
  let raw = ""
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > 1024) return reply(res, 413, { error: "body" })
  }
  const { mode } = JSON.parse(raw)
  if (mode !== "signIn" && mode !== "signUp") return reply(res, 400, { error: "mode" })
  await discovery()
  const browser = random()
  const state = random()
  const nonce = random()
  const verifier = random()
  const url = new URL(mode === "signIn" ? "login/oauth/authorize" : "signup/oauth/authorize", identity)
  url.search = new URLSearchParams({
    client_id: CASDOOR_CLIENT_ID, redirect_uri: redirectUri, response_type: "code",
    scope: "openid profile email", state, nonce,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
  })
  flows.set(state, { browser, verifier, nonce, expires: future(expires) })
  setCookie(res, "example_flow", browser, expires)
  return reply(res, 200, { url: url.href })
}

/** 用回调的授权码换取已签名身份，建立宿主自己的短期会话。 */
async function callback(req, res, url) {
  const state = url.searchParams.get("state")
  const flow = flows.get(state)
  const code = url.searchParams.get("code")
  const issuer = url.searchParams.get("iss")
  if (!flow || !code || code.length > 2048 || flow.expires <= Date.now() || flow.browser !== cookie(req, "example_flow")
      || (issuer && issuer !== CASDOOR_ISSUER)) return reply(res, 400, { error: "callback" })
  flows.delete(state)
  const doc = await discovery()
  const tokenEndpoint = new URL(doc.token_endpoint)
  if (!tokenEndpoint.href.startsWith(CASDOOR_ISSUER + "/")) throw Error("Unexpected token endpoint")
  const tokenResponse = await requestCasdoor(tokenEndpoint.pathname, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code", code, code_verifier: flow.verifier,
      client_id: CASDOOR_CLIENT_ID, client_secret: CASDOOR_CLIENT_SECRET, redirect_uri: redirectUri,
    }),
  })
  const token = await tokenResponse.json()
  if (!tokenResponse.ok || typeof token.id_token !== "string") return reply(res, 401, { error: "token" })
  const { payload } = await jwtVerify(token.id_token, doc.jwks, {
    issuer: CASDOOR_ISSUER, audience: CASDOOR_CLIENT_ID, algorithms: ["RS256"], requiredClaims: ["sub", "iat", "exp", "nonce"],
  })
  if (payload.nonce !== flow.nonce || typeof payload.sub !== "string") return reply(res, 401, { error: "identity" })
  sessions.delete(cookie(req, "example_session"))
  const session = random()
  sessions.set(session, { subject: payload.sub, expires: future(sessionSeconds) })
  setCookie(res, "example_flow", "", 0)
  setCookie(res, "example_session", session, sessionSeconds)
  res.writeHead(303, { Location: "/profile", "Cache-Control": "no-store" })
  res.end()
}

/** 资料页只能使用与宿主会话一致的 Casdoor 账号。 */
async function profile(req, res) {
  const session = sessions.get(cookie(req, "example_session"))
  const casdoorCookie = cookie(req, "casdoor_session_id")
  if (!session || session.expires <= Date.now() || !casdoorCookie || !/^[\w.%_-]{1,200}$/.test(casdoorCookie)) {
    return reply(res, 401, { error: "account" })
  }
  const remote = await requestCasdoor("api/get-account", { headers: { Cookie: "casdoor_session_id=" + casdoorCookie } })
    .then((response) => response.json())
  if (remote.status !== "ok" || remote.sub !== session.subject) return reply(res, 403, { error: "account" })
  return reply(res, 200, { subject: session.subject, email: remote.data?.email ?? "" })
}

setInterval(() => {
  for (const records of [flows, sessions]) {
    const now = Date.now()
    for (const [key, value] of records) if (value.expires <= now) records.delete(key)
  }
}, 60_000).unref()

createServer(async (req, res) => {
  const url = new URL(req.url, origin)
  try {
    if (req.method === "POST" && url.pathname === "/host/start") return await start(req, res)
    if (req.method === "GET" && url.pathname === "/host/callback") return await callback(req, res, url)
    if (req.method === "GET" && url.pathname === "/host/profile") return await profile(req, res)
    return reply(res, 404, { error: "path" })
  } catch {
    if (!res.headersSent) reply(res, 400, { error: "request" })
    else res.end()
  }
}).listen(Number(process.env.EXAMPLE_API_PORT || 4193), "127.0.0.1")
