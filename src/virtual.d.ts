declare module "virtual:casdoor-renderer" {
  import type { ComponentType } from "react"
  import type { RenderSession } from "./config"
  export default ComponentType<{ session: RenderSession }>
}
