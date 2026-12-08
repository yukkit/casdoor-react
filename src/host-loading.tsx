import { createContext, useContext, type ReactNode } from "react"
import { createPortal } from "react-dom"

export type HostLoadingSlot = {
  /** 宿主传入的加载内容。 */
  content: ReactNode
  /** 保留宿主样式的 DOM 容器，位于 SDK 的 Shadow DOM 外。 */
  target: HTMLElement
}

export const HostLoadingContext = createContext<HostLoadingSlot | null>(null)

/** Casdoor 等待表单配置时，沿用宿主的加载界面和样式。 */
export function useHostLoading() {
  const slot = useContext(HostLoadingContext)
  return slot ? createPortal(slot.content, slot.target) : null
}
