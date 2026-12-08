# Casdoor v4.34.0 功能对照

2026 年 12 月 8 日，本地实测服务的 `get-version-info` 报告 `v4.34.0`，提交 `fca343e7`，提交偏移为 0。构建固定至 `fca343e7bde73e0cedb4df31027b5e8b080249b1`。EDU 香港应用属于 `ofnil-edu` 组织，后台为登录、注册页配置了标题、样式和隐私页脚。部署使用 `/identity`，香港应用启用注册和登录会话，当前提供商为 Email。实际菜单为验证码、密码、WebAuthn 与 Face ID。测试邮箱使用 Mailpit。另建独立的 OAuth 应用验证安装产物及邀请码。

| 范围 | 原生来源 | SDK 行为与验收 |
| --- | --- | --- |
| 应用选择、配置时效 | `AuthBackend.getApplicationLogin`、`LoginPage`、`SignupPage` | 每次打开按宿主签发的 client ID 取当前应用和组织。核验应用名称，完成两组真实客户端验证。 |
| 登录字段、协议和布局 | `LoginPage` 的 Signin items | 使用原生字段顺序、标签、可见性、协议和提交按钮，支持配置决定的验证码与密码。EDU 实测密码和邮箱验证码登录，都进入同一个业务账号。 |
| 邮箱、短信码与魔法链接 | `LoginPage`、`SendCodeInput`、邮件及短信提供商 | 原生发送、重试、会话与下游页面。Mailpit 验证注册邮箱发码。短信与魔法链接需要相应提供商或邮件模板，尚未逐项实测。 |
| 第三方与企业登录 | `ProviderButtons`、`AuthCallback`、SAML 处理 | 复用原生提供商判断与跳转，外部回调仍走 Casdoor。该测试环境无可用 Google、微信或 SAML 配置，授权往返未实测。 |
| MFA 与恢复、设备认证 | `MfaVerify`、`MfaSetupPage`、`WebAuthn`、`Face ID` | 复用配置判断、设备挑战、动态码及备用码。EDU 实测添加设备通行密钥并用它登录，独立示例实测 TOTP 与密码组合登录。人脸、推送、RADIUS 和证书未实测。 |
| 忘记密码、密码更新、同意、补资料 | `ForgetPage`、`UpdatePasswordPage`、`ConsentPage`、`PromptPage` | 作为 SDK 内部步骤处理；外部重置链接按 Casdoor 原生规则打开，未逐项完成所有表单变体。 |
| 公开注册开关 | `enableSignUp`、`disableSelfSignup`、`SignupPage` | 禁止自助注册时登录页隐藏注册入口，直达宿主注册页受限。在香港实际应用切换开关。Casdoor 拒绝无邀请提交，EDU 隐藏公开注册链接，直接打开注册页显示限制。验证后恢复配置。 |
| 注册字段、JSON 配置、校验、审批 | `SignupPage` 与注册项校验模块 | 复用字段可见性、顺序、必填、协议、表单错误和 Casdoor 账号审核。审核、纯手机号和定制字段需相应模板，未做逐项实测。 |
| 邀请链接、预填与额度 | `InvitationBackend`、`SignupPage`、`CheckInvitationCode` | 应用可生成宿主注册链接并将码传给 SDK。EDU 与独立示例都实测邀请预填邮箱、邮件验证码、注册回调和业务会话。香港应用的一次性邀请码使用次数为 1，Casdoor 随后拒绝查询已耗尽的邀请码。 |
| 个人资料、头像与自定义字段 | `AccountPage`、`UserEditPage`、`AccountItemRow` | 只允许宿主已验证用户的自助编辑。EDU 实测保存显示名、页面重开后值保留。头像裁切、头像上传和组织自定义字段未逐项实测。 |
| 联系方式、密码与外部账号绑定 | `ResetModal`、`PasswordModal`、`OAuthWidget` | 复用账号策略、验证码和第三方绑定原生视图。实测验证新邮箱后同步到原 EDU 账号，修改密码后可用新密码进入同一账号。标准网页绑定沿用 Casdoor 回调，其成功后的落点是原生账号页。手机与真实提供商绑定回调未逐项实测。 |
| 会话、通行密钥、MFA、授权记录 | `MySessionTable`、`WebauthnCredentialTable`、`MfaItemsTable`、`ConsentTable` | 复用原生账号页操作与 Casdoor 权限校验。实测通行密钥与 TOTP。会话撤销、授权撤销和其他安全方式未逐项验证。 |
| 原生入口共存 | Casdoor 自己描述的登录、注册和个人资料路由 | SDK 使用独立路由，部署未修改 Casdoor 路由。香港应用的原生邀请链接实测打开并预填受邀邮箱。其他原生入口继续由 Casdoor 服务处理。 |
| 接入产物 | npm 包、业务会话、独立示例 | EDU 三个页面从包入口导入。独立 Vite 应用安装 `npm pack` 产物并通过 TypeScript 构建，以及真实邀请注册、OIDC 和账号页。 |

EDU 使用卡片布局和精简资料区域。前端通过 `<SignUp />` 的 `form.layout` 将注册分成邮箱验证码、密码、教学建档三步，SDK 提供按配置生成的字段和提交操作，Casdoor 在注册提交时校验所有字段。独立示例同时提供默认表单和自己的自定义布局。个人资料按配置显示验证邮箱、密码、添加通行密钥、第三方账号、授权记录和会话。Casdoor v4.34.0 在完整资料表单保存时才处理密钥移除，精简区域使用独立的 WebAuthn 添加流程。

样式隔离允许接入方保留自己的文档标题和主题。SDK 内不运行面向完整 Casdoor 控制台的自定义页面头部和脚本配置。商业版专用集成需要使用与部署一致的源码与许可证，并单独验收。升级时优先比较应用配置、邀请拒绝与额度、第三方回调、MFA、个人资料权限和外部应用打包安装。
