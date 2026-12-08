declare module "virtual:casdoor-renderer" {
  import type { ComponentType, ReactNode } from "react"
  import type { RenderSession } from "./config"
  import type { SignUpFormAppearance } from "./signup-form"
  export default ComponentType<{
    /** 当前认证入口的配置和授权状态。 */
    session: RenderSession
    /** 宿主提供的加载内容。 */
    loading?: ReactNode
    /** 仅在注册入口使用的宿主表单外观。 */
    form?: SignUpFormAppearance
  }>
}
