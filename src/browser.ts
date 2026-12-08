import type { RenderSession } from "./config"

type Navigate = (path: string, replace?: boolean) => void

interface BrowserScope {
  /** 供原生页面使用的本次配置和授权身份。 */
  session: RenderSession
  /** 弹层标记和主题变量所在的私有 DOM 容器。 */
  container: HTMLElement
  /** 带 Casdoor 路径的当前页面及其查询参数。 */
  url: URL
  /** 组件挂载之后的内部导航函数。 */
  navigate?: Navigate
}

let active: BrowserScope | undefined
export let BasePath = ""

/** 接管 SDK 自身的浏览器接口，让宿主的路由和全局变量保持独立。 */
export function openBrowser(session: RenderSession, container: HTMLElement) {
  if (active) throw Error("Another Casdoor screen is already mounted.")
  const next = { session, container, url: session.initial }
  active = next
  BasePath = session.identity.pathname
  return () => { if (active === next) active = undefined }
}

/** 把 Casdoor 的实际位置对应到嵌入组件内部的历史记录。 */
export function updateRoute(path: string, navigate: Navigate) {
  if (!active) return
  active.url = new URL(withBasePath(path), active.session.identity.origin)
  active.navigate = navigate
}

/** Casdoor Radix 弹层仍在 SDK 的样式范围内。 */
export function sdkPortal() {
  return active?.container
}

/** 为固定版本源码提供与本次配置匹配的服务挂载路径。 */
export function getOriginUrl() {
  return active?.session.identity.href ?? ""
}

/** 公开签发者可以与浏览器当前使用的同源代理路径不同。 */
export function oidcIssuer() {
  return active?.session.issuer ?? getOriginUrl()
}

/** 让原生链接保留部署选用的挂载路径。 */
export function withBasePath(path: string) {
  return typeof path === "string" && path.startsWith("/") && !path.startsWith("//") && path !== BasePath
    && !path.startsWith(BasePath + "/") ? BasePath + path : path
}

/** Casdoor 页面使用不带挂载前缀的路由。 */
export function getRoutePath(pathname = sdkLocation.pathname) {
  if (pathname === BasePath) return "/"
  return pathname.startsWith(BasePath + "/") ? pathname.slice(BasePath.length) : pathname
}

/** 开启原生个人资料之前，对照宿主已验证的固定账号编号。 */
export function authorizedAccount(accountSubject: string | undefined) {
  const subject = active?.session.subject
  return !subject || accountSubject === subject
}

/** 让宿主在账号保存后重新读取由它管理的资料。 */
export async function accountRefreshed() {
  const session = active?.session
  if (session?.mode === "profile") await session.config.onProfileChange?.()
}

/** 应用配置来自 Casdoor 校验过的公开接口，同时核对接入方声明的作用域。 */
export function checkApplication(reply: {status?: string; data?: { name?: string }}) {
  const expected = active?.session.config.application
  if (expected && reply.status === "ok" && reply.data?.name !== expected) {
    return { status: "error", msg: "The authorization request belongs to a different Casdoor application." }
  }
  return reply
}

/** 原生页用宿主地址生成公开注册和返回登录的链接。 */
export function sdkSignUpUrl() {
  return new URL(active?.session.config.signUpUrl ?? "/", window.location.origin).href
}

/** 回到宿主相同的账号入口，在那里刷新业务会话。 */
export function sdkProfileUrl() {
  return new URL(active?.session.config.profileUrl ?? "/", window.location.origin).href
}

export function sdkSignInUrl() {
  return new URL(active?.session.config.signInUrl ?? "/", window.location.origin).href
}

/** 登录卡片的页面装饰由宿主控制，账号资料页继续使用自己的布局。 */
export function sdkAuthCard() {
  return active?.session.mode === "profile" ? undefined : active?.session.config.authCard
}

/** 宿主标题只用于发起登录与注册的页面，避免覆盖找回密码等后续步骤。 */
export function sdkAuthHeading() {
  return active?.url.pathname === active?.session.initial.pathname ? sdkAuthCard()?.heading : undefined
}

/** 只允许宿主替换装饰性的 Text 项，协议、验证码与提交字段仍由 Casdoor 渲染。 */
export function sdkReplacesAuthItem(name: string) {
  return /^Text \d+$/.test(name) && sdkAuthHeading()?.replacesTextItem === name
}

const childRoutes = /^\/(?:forget(?:\/|$)|update-password(?:\/|$)|mfa\/setup(?:\/|$)|consent\/|prompt(?:\/|$)|result(?:\/|$))/

/** 仅接管已知的原生页面，提供商的域和回调仍使用真正的浏览器导航。 */
function go(value: string, replace = false) {
  if (!active) return
  const { session, navigate } = active
  const { config, callback, identity } = session
  const url = new URL(value, active.url)
  if (url.protocol !== "https:" && url.protocol !== "http:") return
  if (callback && url.origin === callback.origin && url.pathname === callback.pathname) {
    if (url.searchParams.get("state") !== session.initial.searchParams.get("state")) {
      throw Error("Casdoor returned an unrelated authorization result.")
    }
    if (config.onAuthorization) {
      config.onAuthorization(url)
      return
    }
  }
  if (url.origin === identity.origin && (url.pathname === BasePath || url.pathname.startsWith(BasePath + "/"))) {
    const route = getRoutePath(url.pathname)
    if (route === "/signup/oauth/authorize" && session.mode === "signIn") {
      window.location.assign(config.signUpUrl)
      return
    }
    if (route === "/login/oauth/authorize" && session.mode === "signUp") {
      window.location.assign(config.signInUrl)
      return
    }
    if (route === "/account" && session.mode === "profile") {
      navigate?.(route + url.search + url.hash, replace)
      return
    }
    if (childRoutes.test(route) || (route === "/login/oauth/authorize" && session.mode === "signIn")) {
      navigate?.(route + url.search + url.hash, replace)
      return
    }
  }
  if (replace) window.location.replace(url.href)
  else window.location.assign(url.href)
}

/** Casdoor 模块读取实际路由快照，跳转通过独立的 SDK 导航分发。 */
export const sdkLocation = {
  get href() { return active?.url.href ?? window.location.href },
  set href(value) { go(value) },
  get origin() { return active?.url.origin ?? window.location.origin },
  get protocol() { return active?.url.protocol ?? window.location.protocol },
  get hostname() { return active?.url.hostname ?? window.location.hostname },
  get host() { return active?.url.host ?? window.location.host },
  get port() { return active?.url.port ?? window.location.port },
  get pathname() { return active?.url.pathname ?? window.location.pathname },
  get search() { return active?.url.search ?? "" },
  get hash() { return active?.url.hash ?? "" },
  set hash(value) {
    const url = new URL(this.href)
    url.hash = value
    go(url.href)
  },
  assign: (value: string) => go(value),
  replace: (value: string) => go(value, true),
  reload: () => window.location.reload(),
  toString() { return this.href },
}
