import { useCallback, useEffect, useState, type ReactNode } from "react"

import * as ApplicationBackend from "@/backend/ApplicationBackend"
import * as UserBackend from "@/backend/UserBackend"
import { Loading } from "@/components/common/Loading"
import { Button } from "@/components/ui/button"
import { AccountItemsProvider, useAccountItem } from "@/components/user/AccountItemRow"
import { ConsentTable } from "@/components/user/ConsentTable"
import { MySessionTable } from "@/components/user/MySessionTable"
import { ThirdPartyLogins } from "@/components/user/OAuthWidget"
import { PasswordModal } from "@/components/user/PasswordModal"
import { ResetModal } from "@/components/user/ResetModal"
import { WebauthnCredentialTable } from "@/components/user/WebauthnCredentialTable"
import * as Setting from "@/lib/setting"
import i18n from "@/i18n"

import { accountRefreshed } from "./browser"
import type { ProfileSection } from "./config"
import { useHostLoading } from "./host-loading"

const itemName = {
  email: "Email",
  phone: "Phone",
  password: "Password",
  passkeys: "WebAuthn credentials",
  connectedAccounts: "3rd-party logins",
  sessions: "Sessions",
  consents: "Consents",
} satisfies Record<ProfileSection, string>

type Self = {
  /** 已核实的 Casdoor 用户所在组织。 */
  owner: string
  /** 已核实的 Casdoor 用户名，仅用于原生自助接口。 */
  name: string
}

type Snapshot = {
  /** 读取结果对应的 Casdoor 用户。 */
  key: string
  /** 原生账号接口返回的本人记录。 */
  user: any
  /** Casdoor 按本人解析出的应用和组织设置。 */
  application: any
}

/** 只读取自助功能所需的本人资料和组织配置。 */
async function readProfile({ owner, name }: Self): Promise<Snapshot> {
  const [profile, configuration] = await Promise.all([
    UserBackend.getUser(owner, name),
    ApplicationBackend.getUserApplication(owner, name),
  ])
  if (profile.status !== "ok" || !profile.data || configuration.status !== "ok" || !configuration.data) {
    throw Error("Casdoor profile could not be loaded")
  }
  return {
    key: `${owner}/${name}`,
    user: { ...profile.data, owner, name },
    application: configuration.data,
  }
}

type Props = {
  /** 从已验证 Casdoor 会话取得的当前用户。 */
  account: Self
  /** 宿主要展示的自助功能及其顺序。 */
  sections: readonly ProfileSection[]
  /** 接入方允许显示的第三方类型，省略时使用原生规则。 */
  providerTypes?: readonly string[]
}

/** 同一行呈现设置说明和操作，窄屏时自然换行。 */
function ProfileRow({ name, label, detail, block, children }: {
  /** 对应组织权限的 Casdoor 字段名。 */
  name: string
  /** 已翻译的区域名称。 */
  label: string
  /** 适合直接展示的当前值，例如登录邮箱。 */
  detail?: string
  /** 会话、授权等列表需要单独占一行。 */
  block: boolean
  /** 按当前用户身份执行的自助操作。 */
  children: ReactNode
}) {
  const { visible, disabled } = useAccountItem(name)
  if (!visible) return null
  return (
    <section className={block ? "grid gap-2 py-3" : "flex flex-wrap items-center justify-between gap-3 py-3"}
      data-profile-section={name}>
      <div className="min-w-0">
        <h3 className="text-sm font-medium">{label}</h3>
        {detail && <p className="mt-1 break-all text-sm text-muted-foreground">{detail}</p>}
      </div>
      <fieldset disabled={disabled} className="min-w-0 disabled:opacity-60">{children}</fieldset>
    </section>
  )
}

/** 独立渲染自助区域，复用 Casdoor 的动作、弹窗和字段权限。 */
export default function ProfileSections({ account, sections, providerTypes }: Props) {
  const loading = useHostLoading()
  const { owner, name } = account
  const key = `${owner}/${name}`
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [failedKey, setFailedKey] = useState<string>()
  const [attempt, setAttempt] = useState(0)

  /** 自助操作直接由 Casdoor 保存，刷新后同时通知宿主同步。 */
  const refresh = useCallback(() => {
    setAttempt((current) => current + 1)
    void accountRefreshed().catch(() => Setting.showMessage("error", i18n.t("general:Failed to connect to server")))
  }, [])

  useEffect(() => {
    if (sections.length === 0) return
    let current = true
    void readProfile({ owner, name })
      .then((loaded) => {
        if (current) {
          setSnapshot(loaded)
          setFailedKey(undefined)
        }
      })
      .catch(() => {
        if (current) setFailedKey(key)
      })
    return () => { current = false }
  }, [attempt, key, name, owner, sections.length])

  if (sections.length === 0) return null
  if (failedKey === key) return (
    <div className="flex flex-wrap items-center gap-3">
      <p role="alert" className="text-sm">{i18n.t("general:Failed to connect to server")}</p>
      <Button variant="outline" size="sm" onClick={() => {
        setFailedKey(undefined)
        setAttempt((current) => current + 1)
      }}>{i18n.t("general:Refresh")}</Button>
    </div>
  )
  if (snapshot?.key !== key) return loading ?? <Loading className="min-h-24" />

  const { user, application } = snapshot
  const organization = application.organizationObj
  const policy = { isAdmin: Setting.isLocalAdminUser(account), isSelfOrAdmin: true, user }

  /** 宿主可以缩小显示范围，Casdoor 原生的可见性仍适用。 */
  const showProvider = (item: { provider?: { type: string } }) =>
    item.provider && Setting.isProviderVisible(item) && (!providerTypes || providerTypes.includes(item.provider.type))
  const visibleProviders = (application.providers ?? []).filter(showProvider)
  const missingProviders = providerTypes?.filter((type) =>
    !visibleProviders.some((item: { provider: { type: string } }) => item.provider.type === type)
  ) ?? []

  const rows: Record<ProfileSection, { label: string; detail?: string; block?: boolean; content: ReactNode }> = {
    email: { label: "general:Email", detail: user.email, content: (
      <ResetModal application={application} destType="email" outlineTrigger buttonText={i18n.t("user:Reset Email...")} />
    ) },
    phone: { label: "general:Phone", detail: user.phone, content: (
      <ResetModal application={application} destType="phone" countryCode={user.countryCode ?? ""}
        outlineTrigger buttonText={i18n.t("user:Reset Phone...")} />
    ) },
    password: { label: "general:Password", content: (
      <PasswordModal user={user} userName={name} organization={organization}
        account={account} outlineTrigger onPasswordUpdated={refresh} />
    ) },
    passkeys: { label: "user:Passkeys", content: (
      <WebauthnCredentialTable table={user.webauthnCredentials ?? []} isSelf
        addLabel={i18n.t("user:Add a passkey")} refresh={refresh} />
    ) },
    connectedAccounts: { label: "user:3rd-party logins", block: true, content: (
      <>
        <ThirdPartyLogins user={user} application={application} account={account}
          filter={showProvider} onUnlinked={refresh} />
        {missingProviders.map((type) => (
          <div key={type} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span>{i18n.t(`login:${type}`, { defaultValue: type })}</span>
            <span className="text-muted-foreground">{i18n.t("user:Provider unavailable for this account")}</span>
          </div>
        ))}
        {visibleProviders.length === 0 && missingProviders.length === 0 && (
          <p className="text-sm text-muted-foreground">{i18n.t("user:No third-party sign-in methods are available")}</p>
        )}
      </>
    ) },
    sessions: { label: "general:Sessions", block: true, content: <MySessionTable /> },
    consents: { label: "consent:Consents", block: true, content: (
      user.applicationScopes?.length ? <ConsentTable table={user.applicationScopes} onUpdateTable={refresh} /> : (
        <p className="text-sm text-muted-foreground">{i18n.t("user:No app authorizations yet")}</p>
      )
    ) },
  }

  return (
    <AccountItemsProvider {...policy} organization={organization}>
      <div className="casdoor-profile-sections divide-y divide-border">
        {[...new Set(sections)].map((section) => {
          const { label, detail, block, content } = rows[section]
          return <ProfileRow key={section} name={itemName[section]} label={i18n.t(label)} detail={detail} block={!!block}>
            {content}
          </ProfileRow>
        })}
      </div>
    </AccountItemsProvider>
  )
}
