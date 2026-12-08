import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

const revision = "fca343e7bde73e0cedb4df31027b5e8b080249b1"
const vendor = new URL("../vendor/", import.meta.url)
const source = new URL("web/src/", vendor)
const marker = new URL(".revision", vendor)
const script = fileURLToPath(import.meta.url)
const fingerprint = revision + ":" + createHash("sha256").update(readFileSync(script)).digest("hex")
if (existsSync(marker) && readFileSync(marker, "utf8") === fingerprint) process.exit(0)

rmSync(vendor, { recursive: true, force: true })
mkdirSync(vendor, { recursive: true })
const checkout = process.env.CASDOOR_SOURCE
const buffering = { maxBuffer: 100 * 1024 * 1024 }
const archive = checkout
  ? execFileSync("git", ["-C", checkout, "archive", revision, "web", "LICENSE"], buffering)
  : execFileSync("curl", ["--fail", "--silent", "--show-error", "--location", "--retry", "2",
      "--max-time", "45", "https://codeload.github.com/casdoor/casdoor/tar.gz/" + revision], buffering)
const archiveEntries = checkout ? [] : [
  "--strip-components=1", `casdoor-${revision}/web`, `casdoor-${revision}/LICENSE`,
]
execFileSync("tar", [checkout ? "-xf" : "-xzf", "-", "-C", fileURLToPath(vendor),
  ...archiveEntries], { input: archive })

/** 修改固定版本的接合点，源码不符合预期时停止构建。 */
function adapt(name, edits) {
  const url = new URL(name, source)
  let code = readFileSync(url, "utf8")
  for (const [before, after] of edits) {
    if (!code.includes(before)) throw Error("Casdoor adapter no longer matches " + name + " " + before)
    code = code.replace(before, after)
  }
  writeFileSync(url, code)
}

writeFileSync(new URL("lib/base-path.ts", source), `export { BasePath, getRoutePath, getOriginUrl, withBasePath } from "virtual:casdoor-host"`)
adapt("lib/setting.tsx", [
  ["export const ServerUrl = BasePath;", 'import { oidcIssuer } from "virtual:casdoor-host";\nexport { BasePath as ServerUrl } from "virtual:casdoor-host";'],
  ['return eval("(" + s + ")");', 'return JSON.parse(s);'],
  ['  return document.querySelector("meta[name=\\\"casdoor-issuer\\\"]")?.getAttribute("content") || getFullServerUrl();', "  return oidcIssuer();"],
])
adapt("pages/auth/LoginPage.tsx", [
  ['const signupUrl = Setting.getSignupLink(application) ?? "/signup";', 'const signupUrl = sdkSignUpUrl();'],
  ['{signupUrl.startsWith("/") ? (\n            <Link to={signupUrl} onClick={Setting.storeSigninUrl} className={signupClass}>{signupText}</Link>\n          ) : (\n            <a href={signupUrl} onClick={Setting.storeSigninUrl} className={signupClass}>{signupText}</a>\n          )}', '<a href={signupUrl} className={signupClass}>{signupText}</a>'],
])
adapt("pages/auth/SignupPage.tsx", [
  ['const signinLink = Setting.getStoredSigninUrl() || Setting.getLoginLink(application) || "/login";',
    'const signinLink = sdkSignInUrl();'],
  ['<Button className="w-full" onClick={() => Setting.goToLink(signinLink)}>', '<Button className="w-full" onClick={() => sdkLocation.assign(signinLink)}>'],
])
adapt("pages/UserEditPage.tsx", [
  ['} else if (self || !isAdmin) {\n            navigate("/");',
    '} else if (self) {\n            sdkLocation.assign(sdkProfileUrl());\n          } else if (!isAdmin) {\n            navigate("/");'],
])
adapt("hooks/use-account.tsx", [
  ["import * as React", 'import { authorizedAccount, accountRefreshed } from "virtual:casdoor-host";\nimport * as React'],
  ['if (res.status === "ok") {', 'if (res.status === "ok" && authorizedAccount(res.sub)) {'],
  ['    const query = consumeQueryCredentials();\n    fetchAccount(query);', '    fetchAccount();'],
  ['reload: () => fetchAccount(""),','reload: async () => { await fetchAccount(""); await accountRefreshed(); },'],
])
adapt("backend/AuthBackend.ts", [
  ["export function getApplicationLogin(params)", 'import { checkApplication } from "virtual:casdoor-host";\n\nexport function getApplicationLogin(params)'],
  ['  }).then(res => res.json());\n}\n\nexport function startDeviceLogin', '  }).then(res => res.json()).then(checkApplication);\n}\n\nexport function startDeviceLogin'],
])
adapt("hooks/use-application-chrome.ts", [
  ["const root = document.documentElement;", "const root = sdkPortal()!;"],
])
adapt("hooks/use-theme.tsx", [
  ["const root = document.documentElement;", "const root = sdkPortal()!;"],
  ['document.documentElement.classList.contains("dark")', 'sdkPortal()!.classList.contains("dark")'],
  ["const root = document.documentElement;", "const root = sdkPortal()!;"],
])
adapt("components/auth/AuthLayout.tsx", [
  ["useApplicationHelmet(", "skipApplicationHelmet("],
  ["useCustomHead(", "skipCustomHead("],
  ["const PHONE_QUERY", "const skipApplicationHelmet = (..._args: unknown[]) => undefined;\nconst skipCustomHead = (..._args: unknown[]) => undefined;\n\nconst PHONE_QUERY"],
])
for (const [file, name] of Object.entries({
  "alert-dialog": "AlertDialogPortal", dialog: "DialogPortal", sheet: "SheetPortal",
})) {
  adapt(`components/ui/${file}.tsx`, [[`<${name}>`, `<${name} container={sdkPortal()}>`]])
}
for (const [file, name] of Object.entries({
  tooltip: "TooltipPrimitive", select: "SelectPrimitive", "dropdown-menu": "DropdownMenuPrimitive", popover: "PopoverPrimitive",
})) {
  adapt(`components/ui/${file}.tsx`, [[`<${name}.Portal>`, `<${name}.Portal container={sdkPortal()}>`]])
}
const tailwind = new URL("web/tailwind.config.js", vendor)
const tailwindSource = readFileSync(tailwind, "utf8")
writeFileSync(tailwind, 'import animate from "tailwindcss-animate";\n' +
  tailwindSource.replace('require("tailwindcss-animate")', "animate"))
writeFileSync(marker, fingerprint)
