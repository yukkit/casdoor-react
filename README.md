# Casdoor React SDK

`@ofnil/casdoor-react` 把 Casdoor 登录、注册和个人资料装进 React 页面。当前构建基准是 Casdoor **v4.34.0**，提交 `fca343e7bde73e0cedb4df31027b5e8b080249b1`。采用该版本的开源页面、表单规则及浏览器接口。特殊身份提供商和 Casdoor 本来就独立呈现的步骤可以正常导航并返回。

## 安装

推荐使用 Node.js 24 和 npm。在当前仓库构建并生成安装包。

```sh
npm ci
npm pack
```

在接入应用中安装生成的文件。打包文件包含处理浏览器交互的代码、样式和 TypeScript 类型。React 和 React DOM 由接入应用提供，版本为 19。

```sh
npm install ../casdoor-react/ofnil-casdoor-react-0.1.0.tgz
```

源码构建用 curl 和 tar 从 GitHub 提取固定提交的 Web 源码。已有相同版本的 Casdoor 本地 Git 仓库时，可以用 `CASDOOR_SOURCE=/path/to/casdoor npm pack`。更新版本时检查 [功能对照表](docs/feature-parity.md) 并复核构建接合点。

## 接入三个页面

```tsx
import {
  CasdoorProvider,
  SignIn,
  SignUp,
  UserProfile,
  type CasdoorConfig,
} from "@ofnil/casdoor-react"
import "@ofnil/casdoor-react/styles.css"

const config: CasdoorConfig = {
  baseUrl: "/identity",
  application: "my-app",
  clientId: "my-public-client-id",
  signInUrl: "/sign-in",
  signUpUrl: "/sign-up",
  profileUrl: "/profile",
  startAuthorization: async ({ mode, signal }) => {
    const response = await fetch("/auth/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode }),
      signal,
    })
    if (!response.ok) throw Error("Unable to open sign-in")
    return (await response.json()).url
  },
  verifyProfile: async (signal) => {
    const response = await fetch("/auth/profile-session", { signal })
    if (!response.ok) throw Error("Sign in again to manage your profile")
    return response.json()
  },
  onProfileChange: () => refreshMyAppUser(),
}

export function AuthScreen({ page, invitationCode }: {
  page: "sign-in" | "sign-up" | "profile"
  invitationCode?: string
}) {
  return (
    <CasdoorProvider config={config}>
      {page === "profile" ? <UserProfile />
        : page === "sign-up" ? <SignUp invitationCode={invitationCode} />
        : <SignIn />}
    </CasdoorProvider>
  )
}
```

应用可传入 `loading`、`renderError` 和 `className` 来接自己的页面状态与布局。请在一个窗口内挂载当前路由对应的一个 SDK 页面。原生布局使用独立的样式范围，避免改写宿主全局主题。页面打开时读取当前应用设置。应用名称与客户端 ID 可任选其一，也可同时声明。

初始入口加载组件和读取配置时都会沿用 `loading`。它渲染在宿主的页面样式范围内，可以直接用宿主的卡片、颜色和动效。精简资料页读取账号时也沿用这个占位。

### 选择要显示的内容

应用已经有页面背景、语言菜单和页脚时，在 `CasdoorProvider` 的配置中加入 `authCard: {}`。登录和注册只显示认证卡片，卡片里的字段、提示和后续步骤仍由 Casdoor 配置决定。`authCard.heading` 可传品牌名、图标和当前页面标题。

内嵌组件可继承宿主设置的 `--casdoor-primary-hsl`、`--casdoor-foreground-hsl` 和 `--casdoor-input-hsl`。使用 HSL 的三个通道，例如 `252 84% 59%`，组件会为按钮、文字、输入边框和焦点提示使用统一颜色。

`UserProfile` 默认展示完整个人资料。传入 `profileSections` 可按指定顺序组合自助区域。例如：

```tsx
const embeddedConfig: CasdoorConfig = {
  ...config,
  authCard: {},
  profileSections: ["email", "password", "passkeys", "connectedAccounts"],
  profileProviderTypes: ["WeChat", "Google"],
}
```

可另选 `phone`（更改手机号）、`sessions`（登录设备）和 `consents`（应用授权记录）。`connectedAccounts` 沿用 Casdoor 为当前用户应用提供的绑定操作，`profileProviderTypes` 可缩小显示范围。组织的字段权限和提供商配置仍决定实际可用的操作。精简布局支持添加通行密钥，移除已有密钥可在完整资料页保存。

### 自定义注册流程

`<SignUp />` 默认使用 Casdoor 的单页表单。需要重排字段或分步时，传入 `form={{ layout: MyForm, styles: myStyles }}`。`layout` 是一个 React 组件，`styles` 是随应用构建的可选 CSS 字符串，应用在 SDK 的样式范围内。

```tsx
import { Fragment } from "react"
import { SignUp, type SignUpFormLayoutProps } from "@ofnil/casdoor-react"

function MyForm({ items, defaultForm, verifiedContact, onSubmit }: SignUpFormLayoutProps) {
  if (verifiedContact) return defaultForm

  return (
    <form onSubmit={onSubmit}>
      {items.map(({ name, content }) => <Fragment key={name}>{content}</Fragment>)}
    </form>
  )
}

// 放在现有 CasdoorProvider 内。
<SignUp form={{ layout: MyForm }} />
```

分步布局可以用 `validateFields(["Email"])` 检查当前步骤。`onSubmit` 始终校验全部注册项，并处理验证码、协议、邀请、验证码防护和授权回调。宿主布局只接收可显示的联系方式，可以按当前配置返回 `defaultForm`。示例应用的 `/sign-up?layout=custom` 演示了自定义布局。

## 服务端接口

| 阶段 | 宿主负责 | SDK 与 Casdoor 的交接 |
| --- | --- | --- |
| 开始认证 | 按 `mode` 返回 `{ url }`，从服务器生成状态、nonce 和 S256 校验值，并把它们与当前浏览器绑定 | SDK 使用返回的授权地址加载应用与组织配置 |
| 认证回调 | 校验签发者、状态、浏览器绑定、授权码、受众、签名、时限和 nonce。兑换授权码后建立本应用的会话 | 站内表单完成时默认导航到该回调。需要自定义时可传 `onAuthorization(URL)`。第三方跳回后仍由服务端回调完成 |
| 加载账号 | 核对本应用会话与浏览器 Casdoor 会话的固定用户编号一致，返回 `{ subject }` | SDK 在显示个人资料前再次核对 Casdoor 的当前用户 |
| 保存资料 | 在 `onProfileChange` 内读取或同步业务资料 | Casdoor 决定字段权限并验证提交。接入方根据需要保存自己的业务资料 |

把 Casdoor 反代到当前网站的 `/identity` 或指定的子路径。保留原有路径以及会话 Cookie。通过 HTTPS 部署，通行密钥使用设备的 WebAuthn 验证。Casdoor 的签发地址应与部署一致。若同源代理路径和公开签发地址不同，传入 `issuer`。服务端读写账号时坚持使用当前已校验用户身份。客户端密钥和管理员凭据放在服务器环境中。

在 Casdoor 应用里允许 `authorization_code`，登记宿主回调完整地址，启用登录会话并配置 RS256 签名证书。按应用需求设置邮件、短信、验证码、第三方提供商、注册项和 MFA。后台设置「禁止自助注册」后，应用可继续使用邀请注册和按提供商规则允许的首次第三方登录。

### 生成邀请入口

从 Casdoor 管理后台创建目标应用和组织对应的邀请码，再生成宿主页面链接。

```ts
import { invitationUrl } from "@ofnil/casdoor-react"

const link = invitationUrl("/sign-up", casdoorInvitationCode, "https://app.example.com")
```

宿主注册页把 `invitationCode` 查询参数传给 `<SignUp />`。Casdoor 负责邀请有效期、额度、应用与收件人核对。原生 Casdoor 邀请链接仍可使用。业务空间或班级邀请继续使用宿主自己的令牌。若一次邀请需要创建 Casdoor 账号并加入业务空间，在业务注册链接上同时携带两种凭证。

## 跑独立示例

示例有独立的 React 应用与 OIDC 回调服务器。可用另一个 Casdoor 应用测试配置隔离。

```sh
# 在 SDK 根目录生成安装包
npm pack

cd examples/react
cp .env.example .env
npm install --no-save ../../ofnil-casdoor-react-0.1.0.tgz
npm run build
npm run api
```

在另一终端从 `examples/react` 运行 `npm run dev`。打开 `http://localhost:5190/sign-in`、`/sign-up` 或 `/profile`。在 Casdoor 应用中登记 `http://localhost:5190/host/callback`。填写 `.env` 的目标 Casdoor 地址、公开签发者、客户端 ID 和服务端客户端密钥。示例把短期状态和会话放在进程内，用于本地验证；部署时接入应用自己的会话存储。

## 版本与维护

- [公开组件](src/index.tsx)和[配置类型](src/config.ts)定义稳定的 React 接口。
- [构建接合点](scripts/prepare.mjs)锁定 Casdoor 提交，并使原生页面使用宿主传入的路由、样式容器和授权回调。
- [浏览器交接](src/browser.ts)绑定应用配置与当前会话，处理组件内部页面和第三方导航。
- [功能对照表](docs/feature-parity.md)记录来源、可用配置以及哪些场景已实测。
