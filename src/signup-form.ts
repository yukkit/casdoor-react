import type { ComponentType, FormEventHandler, ReactNode } from "react"

export interface SignUpFormItem {
  /** Casdoor 应用配置中的注册项名称。 */
  name: string
  /** 当前应用是否要求填写此注册项。 */
  required: boolean
  /** Casdoor 应用为该注册项配置的规则。 */
  rule?: string
  /** SDK 渲染的原生输入框、操作或说明。 */
  content: ReactNode
  /** 可直接显示的联系方式，密码和验证码不通过布局接口传递。 */
  summary?: string
}

export interface SignUpFormLayoutProps {
  /** 按应用配置排序的可见注册项，含提交按钮。 */
  items: readonly SignUpFormItem[]
  /** SDK 的完整默认表单，可以根据当前配置直接使用。 */
  defaultForm: ReactNode
  /** 从验证码登录流程继承的已验证联系方式。 */
  verifiedContact?: "email" | "phone"
  /** 检查指定注册项的输入并显示字段错误，返回是否可进入下一步。 */
  validateFields: (names: readonly string[]) => boolean
  /** 提交完整注册表单，使用时绑定到宿主布局中的 form。 */
  onSubmit: FormEventHandler<HTMLFormElement>
}

export interface SignUpFormAppearance {
  /** 由宿主提供的 React 组件，可以按需组合注册项。 */
  layout: ComponentType<SignUpFormLayoutProps>
  /** 宿主自己的静态样式，仅用于此注册组件的样式隔离范围。 */
  styles?: string
}
