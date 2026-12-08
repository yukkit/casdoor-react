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
  ['import * as React from "react";', 'import * as React from "react";\nimport { sdkAuthCard, sdkReplacesAuthItem } from "virtual:casdoor-host";'],
  ['  const signinItems = (application.signinItems ?? []) as any[];', '  const signinItems = (application.signinItems ?? []).filter(({name}) => !sdkReplacesAuthItem(name));'],
  ['    return i18next.t("login:WebAuthn");', '    return sdkAuthCard()?.methods?.webAuthn?.label ?? i18next.t("login:WebAuthn");'],
  ['    return i18next.t("login:Face ID");', '    return sdkAuthCard()?.methods?.faceId?.label ?? i18next.t("login:Face ID");'],
  ['? i18next.t("login:Sign in with WebAuthn")', '? (sdkAuthCard()?.methods?.webAuthn?.action ?? i18next.t("login:Sign in with WebAuthn"))'],
  ['? i18next.t("login:Sign in with Face ID")', '? (sdkAuthCard()?.methods?.faceId?.action ?? i18next.t("login:Sign in with Face ID"))'],
  ['const signupUrl = Setting.getSignupLink(application) ?? "/signup";', 'const signupUrl = sdkSignUpUrl();'],
  ['const signupText = item.label || i18next.t("login:sign up now");',
    'const accountLink = sdkAuthCard()?.accountLink;\n      const signupText = item.label || accountLink?.label || i18next.t("login:sign up now");'],
  ['{i18next.t("login:No account?")}</span>', '{accountLink?.prompt ?? i18next.t("login:No account?")}</span>'],
  ['{signupUrl.startsWith("/") ? (\n            <Link to={signupUrl} onClick={Setting.storeSigninUrl} className={signupClass}>{signupText}</Link>\n          ) : (\n            <a href={signupUrl} onClick={Setting.storeSigninUrl} className={signupClass}>{signupText}</a>\n          )}', '<a href={signupUrl} className={signupClass}>{signupText}</a>'],
])
adapt("components/user/OAuthWidget.tsx", [
  ['{`${provider.type}:`}', '{i18next.t(`login:${provider.type}`, { defaultValue: provider.type })}'],
])
adapt("pages/auth/SignupPage.tsx", [
  ['import * as React from "react";', 'import * as React from "react";\nimport { sdkAuthCard, sdkReplacesAuthItem } from "virtual:casdoor-host";\nimport type { SignUpFormAppearance, SignUpFormItem } from "virtual:casdoor-signup-form";'],
  ['export default function SignupPage({application: applicationProp}: {application?: any} = {})', `export default function SignupPage({application: applicationProp, layout: FormLayout}: {
  /** 管理端预览时提供的应用配置。 */
  application?: any;
  /** 接入方可以自行组织注册项。 */
  layout?: SignUpFormAppearance["layout"];
} = {})`],
  ['  const [msg, setMsg]', '  const [submissionError, setSubmissionError] = React.useState("");\n  const [msg, setMsg]'],
  ['  const items = signupItems.filter((item: any) => item.visible);',
    '  const items = signupItems.filter((item: any) => item.visible && !sdkReplacesAuthItem(item.name));'],
  ['  const set = (key: string, value: any) => {\n    setValues((prev) => ({...prev, [key]: value}));',
    '  const set = (key: string, value: any) => {\n    setSubmissionError("");\n    setValues((prev) => ({...prev, ...(key === "email" && value !== prev.email ? {emailCode: ""} : {}), [key]: value}));'],
  ['  const submit = (e: React.FormEvent) => {\n    e.preventDefault();\n\n    // the antd form', `  /** 校验当前布局选择的注册项，最终提交仍校验全部注册项。 */
  const validateFields = (names: readonly string[]) =>
    Object.keys(checkFields(items.filter((item) => names.includes(item.name)))).length === 0;

  const checkFields = (fields: typeof items) => {
    // the antd form`],
  ['    const validated = items.map((item: any) =>', '    const validated = fields.map((item: any) =>'],
  ['    setErrors(found);\n    const firstError', `    setErrors(found);
    return found;
  };

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (loading || captchaVisible) return;
    setSubmissionError("");
    const found = checkFields(items);
    const firstError`],
  ['        if (res.status !== "ok") {\n          Setting.showMessage("error", res.msg);',
    '        if (res.status !== "ok") {\n          if (FormLayout) setSubmissionError(res.msg);\n          else Setting.showMessage("error", res.msg);'],
  ['      .finally(() => {\n        // the spinner stays on while the browser leaves for the application',
    '      .catch(() => setSubmissionError(i18next.t("general:Failed to connect to server")))\n      .finally(() => {\n        // the spinner stays on while the browser leaves for the application'],
  ['{renderLabel(i18next.t("code:Email code"), item.required)}', '{renderLabel(i18next.t("code:Email code"), item.required, "signup-email-code")}'],
  ['errors[field] ? <p className="text-xs text-destructive">', 'errors[field] ? <p role="alert" className="text-xs text-destructive">'],
  ['renderPassword(item, "confirm", i18next.t("general:Confirm"))',
    'renderPassword(item, "confirm", i18next.t("signup:Confirm password"))'],
  ['            className="signup-email-code-input"', '            id="signup-email-code"\n            className="signup-email-code-input"'],
  ['          />\n        </div>\n      ) : null}\n    </React.Fragment>\n  );\n\n  const renderPhone',
    '          />\n          {fieldError("emailCode")}\n        </div>\n      ) : null}\n    </React.Fragment>\n  );\n\n  const renderPhone'],
  ['{renderLabel(i18next.t("code:Phone code"), item.required)}', '{renderLabel(i18next.t("code:Phone code"), item.required, "signup-phone-code")}'],
  ['            className="signup-phone-code-input"', '            id="signup-phone-code"\n            className="signup-phone-code-input"'],
  ['          />\n        </div>\n      ) : null}\n    </React.Fragment>\n  );\n\n  /** A plain text field',
    '          />\n          {fieldError("phoneCode")}\n        </div>\n      ) : null}\n    </React.Fragment>\n  );\n\n  /** A plain text field'],
  ['  const hasSignupButtonItem = signupItems.some((item: any) => item.name === "Signup button");', `  const hasSignupButtonItem = signupItems.some((item: any) => item.name === "Signup button");
  const formItems = shownItems.flatMap((item): SignUpFormItem[] => {
    const content = renderItem(item);
    if (content == null) return [];
    const contact = item.name === "Email or Phone" || item.name === "Phone or Email" ? emailOrPhoneItem(item).name : item.name;
    const summary = contact === "Email" ? values.email : contact === "Phone" ? values.phone : undefined;
    return [{name: item.name, required: !!item.required, rule: item.rule, content, summary}];
  });
  if (!hasSignupButtonItem) {
    formItems.push({name: "Signup button", required: false, content: renderItem({name: "Signup button"})});
  }
  const defaultForm = (
    <form className="space-y-4" onSubmit={submit}>
      {formItems.map(({name, content}) => <React.Fragment key={name}>{content}</React.Fragment>)}
    </form>
  );`],
  [`      <form className="space-y-4" onSubmit={submit}>
        {/* each item styles itself; a "Text N" item holds the HTML, not the CSS */}
        {signupItems.map((item: any) => (
          <CustomStyle key={\`css-\${item.name}\`} css={item.customCss} />
        ))}
        {shownItems.map(renderItem)}
        {hasSignupButtonItem ? null : (
          <Button type="submit" className="signup-button w-full" loading={loading}>
            {i18next.t("account:Sign Up")}
          </Button>
        )}`, `      {signupItems.map((item: any) => (
        <CustomStyle key={\`css-\${item.name}\`} css={item.customCss} />
      ))}
      {submissionError && <Alert variant="destructive" className="mb-4"><AlertDescription>{submissionError}</AlertDescription></Alert>}
      {FormLayout ? <FormLayout items={formItems} defaultForm={defaultForm} verifiedContact={verifiedAddress?.type}
        validateFields={validateFields} onSubmit={submit} /> : defaultForm}`],
  ['        ) : null}\n      </form>\n    </AuthLayout>', '        ) : null}\n    </AuthLayout>'],
  ['const signinLink = Setting.getStoredSigninUrl() || Setting.getLoginLink(application) || "/login";',
    'const signinLink = sdkSignInUrl();\n  const accountLink = sdkAuthCard()?.accountLink;'],
  ['{i18next.t("signup:Have account?")}', '{accountLink?.prompt ?? i18next.t("signup:Have account?")}'],
  ['{i18next.t("signup:sign in now")}\n            </a>', '{accountLink?.label ?? i18next.t("signup:sign in now")}\n            </a>'],
  ['<Button className="w-full" onClick={() => Setting.goToLink(signinLink)}>', '<Button className="w-full" onClick={() => sdkLocation.assign(signinLink)}>'],
])
adapt("lib/signup-validation.ts", [
  ['import i18next from "i18next";', 'import i18next from "i18next";\nimport {VerificationCodeLength} from "@/components/auth/CodeInput";'],
  ['    if (item.rule !== "No verification" && required && isBlank(values.emailCode)) {\n      return i18next.t("code:Please input your verification code!");\n    }\n', ""],
  ['    if (item.rule !== "No verification" && required && isBlank(values.phoneCode)) {\n      return i18next.t("code:Please input your phone verification code!");\n    }\n', ""],
  ['    const message = validateSignupItem(item, values, application);\n    if (message) {\n      errors[getSignupItemField(item.name)] = message;\n    }', `    const field = getSignupItemField(item.name);
    const message = validateSignupItem(item, values, application);
    if (message) {
      errors[field] = message;
      return;
    }
    if ((field === "email" || field === "phone") && item.rule !== "No verification" && !isBlank(values[field])) {
      const code = \`\${field}Code\`;
      if (values[code]?.length !== VerificationCodeLength) {
        errors[code] = i18next.t(field === "email" ? "code:Please input your verification code!" : "code:Please input your phone verification code!");
      }
    }`],
])
adapt("components/auth/SendCodeInput.tsx", [
  ['  className?: string;\n  /** called once', '  className?: string;\n  /** 用来关联字段的可见标签。 */\n  id?: string;\n  /** called once'],
  ['  className,\n  onComplete,', '  className,\n  id,\n  onComplete,'],
  ['<CodeInput className={className}', '<CodeInput id={id} className={className}'],
])
adapt("components/auth/CodeInput.tsx", [
  ["    if (document.activeElement === inputRef.current) {",
    "    const input = inputRef.current;\n    const root = input?.getRootNode() as Document | ShadowRoot | undefined;\n    if (input && root?.activeElement === input) {"],
])
adapt("components/user/MySessionTable.tsx", [
  ['import {Badge}', 'import {Button} from "@/components/ui/button";\nimport {Badge}'],
  ['  const [sessions, setSessions] = React.useState<any[] | null>(null);',
    '  const [sessions, setSessions] = React.useState<any[] | null>(null);\n  const [loadFailed, setLoadFailed] = React.useState(false);'],
  ['    MySessionBackend.getMySessions().then((res: any) => {',
    '    setLoadFailed(false);\n    MySessionBackend.getMySessions().then((res: any) => {'],
  ['        Setting.showMessage("error", res.msg);\n      }\n    });\n  }, []);',
    '        setLoadFailed(true);\n      }\n    }).catch(() => setLoadFailed(true));\n  }, []);'],
  ['  const rows = sessions ?? [];', `  if (loadFailed) return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <p role="alert">{i18next.t("general:Failed to connect to server")}</p>
      <Button variant="outline" size="sm" onClick={load}>{i18next.t("general:Refresh")}</Button>
    </div>
  );

  const rows = sessions ?? [];`],
])
adapt("components/user/WebauthnCredentialTable.tsx", [
  ["  onUpdateTable,\n  refresh,", "  onUpdateTable,\n  addLabel,\n  refresh,"],
  ["  onUpdateTable: (rows: any[]) => void;", "  onUpdateTable?: (rows: any[]) => void;\n  addLabel?: string;"],
  ['      <div className="divide-y rounded-lg border">', '      {onUpdateTable && <div className="divide-y rounded-lg border">'],
  ["onConfirm={() => onUpdateTable((table ?? []).filter((_, i) => i !== index))}",
    "onConfirm={() => onUpdateTable(table.filter((_, i) => i !== index))}"],
  ['      </div>\n      <Button variant="outline"', '      </div>}\n      <Button variant="outline"'],
  ['size="sm" disabled={!isSelf}', 'size={onUpdateTable ? "sm" : "default"} disabled={!isSelf}'],
  ['{i18next.t("general:Add")}', '{addLabel ?? i18next.t("general:Add")}'],
])
for (const [name, end] of [["PasswordModal", "onPasswordUpdated"], ["ResetModal", "disabled"]]) {
  adapt(`components/user/${name}.tsx`, [
    ["  disabled?: boolean;", "  disabled?: boolean;\n  /** 账号设置列表使用次级按钮。 */\n  outlineTrigger?: boolean;"],
    [`${end}}: ${name}Props`, `${end}, outlineTrigger}: ${name}Props`],
    ['<Button disabled={disabled} onClick={() => setOpen(true)}>',
      '<Button variant={outlineTrigger ? "outline" : "default"} disabled={disabled} onClick={() => setOpen(true)}>'],
  ])
}
// 同原有语言包一起加载，避免提前注册几个词导致其他翻译缺失。
for (const [language, labels] of Object.entries({
  en: {
    Passkeys: "Passkeys",
    "Add a passkey": "Add a passkey",
    "Provider unavailable for this account": "Unavailable for this account",
    "No third-party sign-in methods are available": "No third-party sign-in methods are available",
    "No app authorizations yet": "No app authorizations yet",
  },
  zh: {
    Passkeys: "通行密钥",
    "Add a passkey": "添加通行密钥",
    "Provider unavailable for this account": "此账号暂不可用",
    "No third-party sign-in methods are available": "暂无可用的第三方登录方式",
    "No app authorizations yet": "你还没有给其他应用授权。",
  },
})) {
  const path = new URL(`locales/${language}/data.json`, source)
  const messages = JSON.parse(readFileSync(path, "utf8"))
  Object.assign(messages.user, labels)
  Object.assign(messages.signup, language === "zh"
    ? { "Confirm password": "确认密码" }
    : { "Confirm password": "Confirm password" })
  writeFileSync(path, JSON.stringify(messages, null, 2) + "\n")
}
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
// 保留 Casdoor 的默认颜色，允许宿主用自己的语义颜色给组件着色。
adapt("index.css", [
  ["--primary: 0 0% 9%;", "--primary: var(--casdoor-primary-hsl, 0 0% 9%);"],
  ["--foreground: 0 0% 9%;", "--foreground: var(--casdoor-foreground-hsl, 0 0% 9%);"],
  ["--card-foreground: 0 0% 9%;", "--card-foreground: var(--foreground);"],
  ["--input: 0 0% 87%;", "--input: var(--casdoor-input-hsl, 0 0% 87%);"],
  ["--ring: 0 0% 9%;", "--ring: var(--primary);"],
])
// 卡片模式复用原生表单与后续步骤，独立页面的装饰只在页面布局中产生。
adapt("components/auth/AuthLayout.tsx", [
  ['import * as React from "react";', 'import * as React from "react";\nimport { sdkAuthCard, sdkAuthHeading } from "virtual:casdoor-host";\nimport { useHostLoading } from "virtual:casdoor-host-loading";'],
  ["  useApplicationHelmet,\n  useApplicationTheme,\n  useCustomHead,", "  useApplicationTheme,"],
  ["  useApplicationHelmet(preview ? null : application);", ""],
  ['  useCustomHead(preview ? undefined : application?.headerHtml, "header", trusted);', ""],
  ['  useCustomHead(preview ? undefined : application?.pageHtml, "page", trusted);', ""],
  ['  useApplicationTheme(shown, !preview);', '  useApplicationTheme(shown, !preview && !sdkAuthCard());'],
  ['  const themeData = useApplicationTheme(application, !preview || themePreview);',
    '  const embedded = !!sdkAuthCard();\n  const themeData = useApplicationTheme(application, !embedded && (!preview || themePreview));'],
  ['return <Loading className="min-h-screen" />;', 'return useHostLoading() ?? <Loading className={sdkAuthCard() ? "min-h-52" : "min-h-screen"} />;'],
  ['className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center"',
    'className={cn("flex flex-col items-center justify-center gap-4 px-4 text-center", sdkAuthCard() ? "py-8" : "min-h-screen")}'],
  ['  const formCss = isMobile ? application?.formCssMobile : application?.formCss;',
    '  const heading = sdkAuthHeading();\n  const formCss = embedded ? undefined : isMobile ? application?.formCssMobile : application?.formCss;'],
  ['  const embedded = Setting.inIframe() && !themePreview && !showcased;\n', ""],
  ['  const bleed = isPhone && !backgroundUrl;', '  const bleed = !embedded && isPhone && !backgroundUrl;'],
  ['        "login-background relative flex min-h-screen flex-col",',
    '        embedded ? "casdoor-auth-card" : "login-background relative flex min-h-screen flex-col",'],
  ['        bleed ? "bg-background" : "bg-muted/40 dark:bg-background",',
    '        !embedded && (bleed ? "bg-background" : "bg-muted/40 dark:bg-background"),'],
  [`      {/* embedded, the panel has no edge of its own: the corner goes to the frame's, the host page's dialog */}\n      {embedded ? corner : null}\n`,
    ""],
  ['      <div className="login-topbar flex items-center justify-end gap-1 p-3 sm:p-4">',
    '      {!embedded && <div className="login-topbar flex items-center justify-end gap-1 p-3 sm:p-4">'],
  ['      </div>\n\n      <div\n        className={cn(\n          "login-content',
    '      </div>}\n\n      <div\n        className={embedded ? undefined : cn(\n          "login-content'],
  ['          className={cn(\n            "mb-auto w-full max-sm:mt-2 sm:mt-auto",',
    '          className={embedded ? undefined : cn(\n            "mb-auto w-full max-sm:mt-2 sm:mt-auto",'],
  ['            {embedded ? null : corner}', '            {corner}'],
  ['              {hideLogo ? null : (', '              {heading || hideLogo ? null : ('],
  ['              {children}', `              {heading && (
                <header className="casdoor-card-heading">
                  <div>{heading.icon && <span aria-hidden="true">{heading.icon}</span>}{heading.brand}</div>
                  <h1>{heading.title}</h1>
                </header>
              )}
              {children}
              {embedded && footer && <div className="casdoor-card-footer">{footer}</div>}`],
  ['{footer ? <div className="mt-6 px-4 text-center text-sm text-muted-foreground">',
    '{!embedded && footer ? <div className="mt-6 px-4 text-center text-sm text-muted-foreground">'],
  ['          {!preview && showCloudLoginLink() ? (', '          {!embedded && !preview && showCloudLoginLink() ? ('],
  ['      {footerHtml ? (', '      {embedded ? null : footerHtml ? ('],
  ['      {preview ? null : <ThemeShowcaseBar />}', '      {preview || embedded ? null : <ThemeShowcaseBar />}'],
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
