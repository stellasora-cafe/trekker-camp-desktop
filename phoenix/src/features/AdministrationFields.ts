// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import type { ServerGroup } from "../camp/admin-settings";

export const serverPages: Record<string, { title: string; groups: ServerGroup[] }> = {
  "/admin/settings": {
    title: "常规设置",
    groups: [
      { id: "info", label: "关于", icon: "info-circle", open: true, fields: [
        { key: "name", label: "服务器名称" },
        { key: "shortName", label: "简称 (可选)", note: "如果服务器的正式名称很长，可以用简称或者別名来替代。" },
        { key: "description", label: "服务器简介", type: "area" },
        { key: "maintainerName", label: "管理员名称" },
        { key: "maintainerEmail", label: "管理员电子邮箱" },
        { key: "tosUrl", label: "服务条款地址" },
        { key: "privacyPolicyUrl", label: "隐私政策地址" },
        { key: "inquiryUrl", label: "联络地址", note: "用来指定诸如向服务运营商咨询的论坛地址，或记载了运营商联系方式之类的网页地址。" },
        { key: "repositoryUrl", label: "仓库地址", note: "若源代码所在的仓库是公开的，请填入对应的 URL。若并未追加或者修改 Misskey 的代码，请填入 https://github.com/misskey-dev/misskey。" },
        { key: "impressumUrl", label: "运营商信息地址", note: "德国等国家和地区有义务展示此类信息（Impressum）。" },
      ] },
      { id: "achievement", label: "成就设置", icon: "award", note: "维护“旋律无处不在”的音乐名单。每行填写一项，保存后对新发帖立即生效，无需重启或刷新页面；已获得的成就会保留。", fields: [
        { key: "musicBilibiliIds", label: "B站音乐 BV 号", type: "lines", note: "填写完整 BV 号。帖子正文含任一指定 BV 号即可达成，分享链接中的 BV 号也有效。" },
        { key: "musicNeteaseIds", label: "网易云音乐歌曲 ID", type: "lines", note: "填写歌曲链接中 id= 后的纯数字 ID。支持网页和手机版歌曲链接；短链接请先展开为含歌曲 ID 的链接。" },
        { key: "musicUrls", label: "其他音乐链接", type: "lines", note: "填写完整 HTTP(S) 链接，帖子正文包含任一链接即可达成。可维护 YouTube、Spotify 或其他音乐平台的链接。" },
      ] },
      { id: "pinned", label: "置顶用户", icon: "user-star", fields: [
        { key: "pinnedUsers", label: "置顶用户", type: "lines", note: "在 “发现” 页面中使用换行标记要置顶的用户。" },
      ] },
      { id: "worker", label: "ServiceWorker", icon: "world-cog", fields: [
        { key: "enableServiceWorker", label: "启用 ServiceWorker", type: "toggle", note: "您需要启用推送通知" },
        { key: "swPublicKey", label: "Public key", when: "enableServiceWorker" },
        { key: "swPrivateKey", label: "Private key", type: "secret", when: "enableServiceWorker" },
      ] },
      { id: "ad", label: "广告设置", icon: "ad", fields: [
        { key: "notesPerOneAd", label: "实时更新时插入广告的间隔（每条帖文）", type: "number", note: "设为 0 将不在实时更新时间线中投放广告", min: 0 },
      ] },
      { id: "preview", label: "设置 URL 预览", icon: "world-search", fields: [
        { key: "urlPreviewEnabled", label: "启用 URL 预览", type: "toggle" },
        { key: "urlPreviewAllowRedirect", label: "允许预览目标的重定向", type: "toggle", note: "如果输入的 URL 被重定向，可设置是否跟随重定向目标并显示预览。禁用此选项将节省服务器资源，但重定向目标的内容将不会显示。", when: "urlPreviewEnabled" },
        { key: "urlPreviewRequireContentLength", label: "仅在能取得 Content-Length 时生成预览", type: "toggle", note: "如果目标服务器不返回 Content-Length，则不生成预览。", when: "urlPreviewEnabled" },
        { key: "urlPreviewMaximumContentLength", label: "Content-Length 的最大值（byte）", type: "number", note: "如果 Content-Length 超过这个值，则不生成预览。", when: "urlPreviewEnabled" },
        { key: "urlPreviewTimeout", label: "超时阈值（ms）", type: "number", note: "如果获取预览所用时间超过这个值，则不生成预览。", when: "urlPreviewEnabled" },
        { key: "urlPreviewUserAgent", label: "User-Agent", note: "设定获取预览时使用的 User-Agent。留空时将使用默认的 User-Agent。", when: "urlPreviewEnabled" },
        { key: "urlPreviewSummaryProxyUrl", label: "用来生成预览的代理的 endpoint。", note: "[如不使用请留空] 不使用 Misskey 本体，而是通过 Summaly Proxy 生成预览。", when: "urlPreviewEnabled" },
        { key: "urlPreviewSensitiveList", label: "限制显示缩略图的 URL", type: "lines", note: "AND 条件用空格分隔，OR 条件用换行符分隔，正则表达式用斜线包裹。成功匹配则不再显示缩略图。", when: "urlPreviewEnabled" },
      ] },
    ],
  },
  "/admin/branding": {
    title: "品牌",
    groups: [
      { id: "branding", mode: "footer", fields: [
        { key: "entrancePageStyle", label: "入口页面样式", type: "radio", choices: {classic: "classic", simple: "simple"} },
        { key: "showTimelineForVisitor", label: "显示时间线", type: "toggle" },
        { key: "showActivitiesForVisitor", label: "显示活动", type: "toggle" },
        { key: "iconUrl", label: "图标 URL" },
        { key: "app192IconUrl", label: "图标 URL (192x192)", note: "指定当 {host} 显示为 app 时的图标。 如作为书签添加到 PWA 或手机主屏幕时 因为有可能会被裁切为圆形或者圆角矩形，建议使用边缘带有留白背景的图标。 分辨率必须为 192x192。" },
        { key: "app512IconUrl", label: "图标 URL (512x512)", note: "指定当 {host} 显示为 app 时的图标。 如作为书签添加到 PWA 或手机主屏幕时 因为有可能会被裁切为圆形或者圆角矩形，建议使用边缘带有留白背景的图标。 分辨率必须为 512x512。" },
        { key: "bannerUrl", label: "横幅 URL" },
        { key: "backgroundImageUrl", label: "背景图片的链接" },
        { key: "notFoundImageUrl", label: "没有与指定 URL 对应的页面。" },
        { key: "infoImageUrl", label: "无" },
        { key: "serverErrorImageUrl", label: "出错了" },
        { key: "themeColor", label: "主题颜色", type: "color" },
        { key: "defaultLightTheme", label: "服务器默认浅色主题", type: "area", note: "以对象格式输入主题代码" },
        { key: "defaultDarkTheme", label: "服务器默认深色主题", type: "area", note: "以对象格式输入主题代码" },
        { key: "repositoryUrl", label: "仓库地址" },
        { key: "feedbackUrl", label: "反馈地址" },
        { key: "manifestJsonOverride", label: "覆盖 manifest.json", type: "area" },
      ] },
    ],
  },
  "/admin/moderation": {
    title: "管理",
    groups: [
      { id: "registration", mode: "immediate", fields: [
        { key: "disableRegistration", label: "开放注册", type: "toggle", note: "若在一段时间内没有检测到管理活动，为防止垃圾信息，此设定将自动关闭。\n开放注册有风险。建议仅当能够持续监控服务器，并在出现问题时能够立即响应时才打开它。" },
        { key: "ugcVisibilityForVisitor", label: "用户生成内容对非用户的可见性", type: "select", note: "对于防止诸如难以管理的不适当的远程内容通过自己的服务器意外地在互联网上公开等问题很有用。 包含服务器接收到的远程内容在内，无条件将服务器上的所有内容公开在互联网上存在风险。特别是对去中心化的特性不是很了解的访问者有可能将远程服务器上的内容误认为是在此服务器内生成的，需要特别留意。", choices: {all: "全部公开", local: "仅公开本地内容，隐藏远程内容", none: "全部隐藏"} },
      ] },
      { id: "preservedUsernames", label: "保留的用户名", icon: "user-off", mode: "save", fields: [
        { key: "preservedUsernames", label: "保留的用户名", type: "lines", note: "列出需要保留的用户名，使用换行来作为分割。被指定的用户名在建立账户时无法使用，但由管理员所创建的账户不受该限制。此外，现有的账户也不会受到影响。" },
      ] },
      { id: "sensitiveWords", label: "敏感词", icon: "message-exclamation", mode: "save", fields: [
        { key: "sensitiveWords", label: "敏感词", type: "lines", note: "包含这些词的帖子将只在首页可见。可用换行来设定多个词。 AND 条件用空格分隔，正则表达式用斜线包裹。" },
      ] },
      { id: "prohibitedWords", label: "禁用词", icon: "message-x", mode: "save", fields: [
        { key: "prohibitedWords", label: "禁用词", type: "lines", note: "发布包含设定词汇的帖子时将出错。可用换行设定多个关键字。 AND 条件用空格分隔，正则表达式用斜线包裹。" },
      ] },
      { id: "prohibitedWordsForNameOfUser", label: "用户名中禁止的词", icon: "user-x", mode: "save", fields: [
        { key: "prohibitedWordsForNameOfUser", label: "用户名中禁止的词", type: "lines", note: "更改用户名时，如果用户名中包含此列表里的词汇，用户的改名请求将被拒绝。持有管理员权限的用户不受此限制。 AND 条件用空格分隔，正则表达式用斜线包裹。" },
      ] },
      { id: "hiddenTags", label: "隐藏标签", icon: "eye-off", mode: "save", fields: [
        { key: "hiddenTags", label: "隐藏标签", type: "lines", note: "设定的标签将不会在时间线上显示。可使用换行来设置多个标签。" },
      ] },
    ],
  },
  "/admin/verification-settings": {
    title: "短信验证码",
    groups: [
      { id: "sms", mode: "footer", fields: [
        { key: "enablePhoneVerification", label: "使用手机验证码", type: "toggle", note: "保存后立即生效。关闭后仅使用邮箱验证注册，并停用手机绑定、换绑和短信找回。" },
        { key: "allowEmailSignup", label: "同时允许邮箱注册", type: "toggle", note: "启用手机验证码时，用户也可以选择验证邮箱后注册。请先配置邮件服务器。", when: "enablePhoneVerification" },
        { key: "accessKeyId", label: "AccessKey ID", when: "enablePhoneVerification" },
        { key: "accessKeySecret", label: "AccessKey Secret", type: "secret", when: "enablePhoneVerification" },
        { key: "signName", label: "阿里云短信签名", when: "enablePhoneVerification" },
        { key: "templateCode", label: "注册模板（100001）", when: "enablePhoneVerification" },
        { key: "changePhoneTemplateCode", label: "换绑模板（100002）", when: "enablePhoneVerification" },
        { key: "resetPasswordTemplateCode", label: "重置密码模板（100003）", when: "enablePhoneVerification" },
        { key: "bindPhoneTemplateCode", label: "绑定新手机模板（100004）", when: "enablePhoneVerification" },
        { key: "verifyPhoneTemplateCode", label: "验证原手机模板（100005）", when: "enablePhoneVerification" },
        { key: "schemeName", label: "认证方案前缀（1–12 位字母、数字、下划线或短横线）", when: "enablePhoneVerification" },
        { key: "interval", label: "发送间隔（秒）", type: "number", min: 30, max: 3600, when: "enablePhoneVerification" },
        { key: "validTime", label: "验证码有效期（秒，60的倍数）", type: "number", min: 60, max: 1800, step: 60, when: "enablePhoneVerification" },
        { key: "perAddressHourly", label: "单手机号每小时上限", type: "number", min: 1, max: 100, when: "enablePhoneVerification" },
        { key: "perAddressDaily", label: "单手机号每日上限", type: "number", min: 1, max: 1000, when: "enablePhoneVerification" },
        { key: "ipHourly", label: "单 IP 每小时上限", type: "number", min: 1, max: 10000, when: "enablePhoneVerification" },
        { key: "ipDaily", label: "单 IP 每日上限", type: "number", min: 1, max: 100000, when: "enablePhoneVerification" },
        { key: "accountHourly", label: "单账号每小时上限", type: "number", min: 1, max: 100, when: "enablePhoneVerification" },
        { key: "accountDaily", label: "单账号每日上限", type: "number", min: 1, max: 1000, when: "enablePhoneVerification" },
        { key: "globalDaily", label: "全站每日上限", type: "number", note: "北京时间每日0点重置，失败请求也计入额度。", min: 1, max: 100000, when: "enablePhoneVerification" },
        { key: "attempts", label: "验证码尝试次数上限", type: "number", min: 1, max: 10, when: "enablePhoneVerification" },
      ] },
    ],
  },
  "/admin/email-settings": {
    title: "邮件服务器",
    groups: [
      { id: "email", mode: "footer", fields: [
        { key: "enableEmail", label: "启用发送邮件功能", type: "toggle", note: "用于确认电子邮件和密码重置" },
        { key: "restrictSignupEmailDomains", label: "仅允许 QQ 邮箱和 Gmail 注册", type: "toggle", note: "仅限制新账号的邮箱注册，支持 @qq.com 和 @gmail.com；关闭「QQ 邮箱仅允许数字邮箱注册」后，也支持 @foxmail.com 别名。" },
        { key: "requireNumericQqEmail", label: "QQ 邮箱仅允许数字邮箱注册", type: "toggle", note: "QQ 邮箱须使用 QQ 号码@qq.com；Gmail 和其他已允许的邮箱不受此项影响。" },
        { key: "email", label: "电子邮件地址", when: "enableEmail" },
        { key: "smtpHost", label: "主机名", when: "enableEmail" },
        { key: "smtpPort", label: "端口", type: "number", when: "enableEmail" },
        { key: "smtpUser", label: "用户名", when: "enableEmail" },
        { key: "smtpPass", label: "密码", type: "secret", when: "enableEmail" },
        { key: "smtpSecure", label: "在 SMTP 连接中使用隐式 SSL / TLS", type: "toggle", note: "使用 STARTTLS 时关闭。", when: "enableEmail" },
      ] },
    ],
  },
  "/admin/object-storage": {
    title: "对象存储",
    groups: [
      { id: "storage", mode: "footer", fields: [
        { key: "useObjectStorage", label: "使用对象存储", type: "toggle" },
        { key: "objectStorageBaseUrl", label: "Base URL", note: "用于参考的 URL，如果您正在使用 CDN 或 Proxy，请填入服务商提供的 URL；S3：“https:// .s3.amazonaws.com”；GCS：“https://storage.googleapis.com/ ”", when: "useObjectStorage" },
        { key: "objectStorageBucket", label: "存储桶", note: "请指定使用的对象存储服务的存储桶名称。", when: "useObjectStorage" },
        { key: "objectStoragePrefix", label: "前缀", note: "文件将存储在此前缀的目录下。", when: "useObjectStorage" },
        { key: "objectStorageEndpoint", label: "端点", note: "如果你使用 AWS S3 请留空。否则请根据你使用的服务商的说明来进行设置，指定端点形式为“ ”或“ : ”。", when: "useObjectStorage" },
        { key: "objectStorageRegion", label: "可用区", note: "指定一个可用区，例如“xx-east-1”。 如果您的对象存储服务没有可用区概念，请将其留空或填写“us-east-1”。如果引用 AWS 的配置文件或环境变量，则留空。", when: "useObjectStorage" },
        { key: "objectStorageAccessKey", label: "Access key", when: "useObjectStorage" },
        { key: "objectStorageSecretKey", label: "Secret key", type: "secret", when: "useObjectStorage" },
        { key: "objectStorageUseSSL", label: "使用 SSL", type: "toggle", note: "如果不使用 https 进行 API 连接，请关闭。", when: "useObjectStorage" },
        { key: "objectStorageUseProxy", label: "使用代理", type: "toggle", note: "如果不使用代理进行 API 连接，请关闭。", when: "useObjectStorage" },
        { key: "objectStorageSetPublicRead", label: "上传时设置为 public-read", type: "toggle", when: "useObjectStorage" },
        { key: "objectStorageS3ForcePathStyle", label: "s3ForcePathStyle", type: "toggle", note: "启用 s3ForcePathStyle 会强制将存储桶名称指定为 URL 中路径的一部分，而不是主机名。使用自托管 Minio 等时可能需要启用。", when: "useObjectStorage" },
      ] },
    ],
  },
  "/admin/security": {
    title: "安全",
    groups: [
      { id: "detection", label: "检测到敏感媒体", note: "使用机器学习技术自动检测敏感媒体，以便进行审核。服务器负载将略微增加。\n检测敏感媒体已分离至外部服务 (sensitive-detector)。若要使用，需额外部署 Sidecar 服务，并设置下方的连接 URL。未设定时将不会进行检测（视为非敏感媒体）。", fields: [
        { key: "sensitiveMediaDetection", label: "检测到敏感媒体", type: "radio", choices: {none: "无", all: "全部", local: "仅限本地"} },
        { key: "sensitiveMediaDetectionApiUrl", label: "检测服务的连接 URL", note: "sensitive-detector 服务的 base URL（如：http://localhost:3009）。若是连接至部署在专用网络上的服务，请在配置文件中的 allowedPrivateNetworks 里允许目标网络。若是使用了代理，请一并设置 proxyBypassHosts。留空则不进行敏感媒体检测。" },
        { key: "sensitiveMediaDetectionApiKey", label: "API 密钥", type: "secret", note: "若服务端有设置验证（Bearer token）则填写，未设置则留空。" },
        { key: "sensitiveMediaDetectionTimeout", label: "超时（毫秒）", type: "number", note: "此为单次检测请求的超时时长。", min: 1 },
        { key: "sensitiveMediaDetectionMaxImagesPerRequest", label: "单次检测请求最大图像数量", type: "number", note: "此为在检测动画等多帧图像时，单次请求中可发送的图像数量上限。超出此值时动画将被拆分并按序发送。请勿将此值设为超出 sensitive-detector 侧的 maxParts 的值（默认：10），否则对应的分块将全被视为非敏感媒体。", min: 1 },
        { key: "sensitiveMediaDetectionSensitivity", label: "检测敏感度", type: "range", note: "敏感度较低，则误检（假阳性）会减少；敏感度较高，则漏检（假阴性）会减少。", min: 0, max: 4, step: 1 },
        { key: "enableSensitiveMediaDetectionForVideos", label: "启用对视频的检测 测试", type: "toggle", note: "除了静止图像之外，还对视频进行分析。服务器负载会略微增加。" },
        { key: "setSensitiveFlagAutomatically", label: "自动设置 NSFW 标签 (不推荐)", type: "toggle", note: "即使关闭此配置，识别结果也会在内部保存。" },
      ] },
      { id: "email-validation", label: "Active Email Validation", note: "开启用户的电子邮件地址验证，判断它是一次性的电子邮件地址，还是可以实际通信的地址。关闭时，则只检查字符串是否正确。", fields: [
        { key: "enableActiveEmailValidation", label: "Enable", type: "toggle" },
        { key: "enableVerifymailApi", label: "Use Verifymail.io API", type: "toggle" },
        { key: "verifymailAuthKey", label: "Verifymail.io API Auth Key", type: "secret" },
        { key: "enableTruemailApi", label: "Use TrueMail API", type: "toggle" },
        { key: "truemailInstance", label: "TrueMail API Instance" },
        { key: "truemailAuthKey", label: "TrueMail API Auth Key", type: "secret" },
      ] },
      { id: "banned", label: "Banned Email Domains", fields: [
        { key: "bannedEmailDomains", label: "Banned Email Domains List", type: "lines" },
      ] },
      { id: "logging", label: "Log IP address", fields: [
        { key: "enableIpLogging", label: "Enable", type: "toggle" },
      ] },
    ],
  },
  "/admin/external-services": {
    title: "外部服务",
    groups: [
      { id: "analytics", label: "Google Analytics 测试", mode: "save", fields: [
        { key: "googleAnalyticsMeasurementId", label: "Measurement ID" },
      ] },
      { id: "deepl", label: "DeepL Translation", mode: "save", fields: [
        { key: "deeplAuthKey", label: "Auth Key", type: "secret" },
        { key: "deeplIsPro", label: "Pro account", type: "toggle" },
      ] },
    ],
  },
  "/admin/performance": {
    title: "性能",
    groups: [
      { id: "stats", mode: "immediate", fields: [
        { key: "enableServerMachineStats", label: "公开服务器硬件统计信息", type: "toggle", note: "关闭该选项可以提高性能。" },
        { key: "enableIdenticonGeneration", label: "启用生成用户 Identicon", type: "toggle", note: "关闭该选项可以提高性能。" },
      ] },
      { id: "ftt", label: "Misskey® Fan-out Timeline Technology™ (FTT)", icon: "bolt", open: true, fields: [
        { key: "enableFanoutTimeline", label: "启用", type: "toggle", note: "当启用时，可显著提高获取各种时间线时的性能，并减轻数据库的负荷。但是相对的 Redis 的内存使用量将会增加。如果服务器的内存不是很大，又或者运行不稳定的话可以把它关掉。" },
        { key: "enableFanoutTimelineDbFallback", label: "回退到数据库", type: "toggle", note: "当启用时，若时间线未被缓存，则将额外查询数据库。禁用该功能可通过不执行回退处理进一步减少服务器负载，但会限制可检索的时间线范围。", when: "enableFanoutTimeline" },
        { key: "perLocalUserUserTimelineCacheMax", label: "perLocalUserUserTimelineCacheMax", type: "number", when: "enableFanoutTimeline" },
        { key: "perUserHomeTimelineCacheMax", label: "perUserHomeTimelineCacheMax", type: "number", when: "enableFanoutTimeline" },
        { key: "perUserListTimelineCacheMax", label: "perUserListTimelineCacheMax", type: "number", when: "enableFanoutTimeline" },
      ] },
      { id: "rbt", label: "Misskey® Reactions Boost Technology™ (RBT)", icon: "bolt", open: true, fields: [
        { key: "enableReactionsBuffering", label: "启用", type: "toggle", note: "开启时可显著提高发送回应时的性能，及减轻数据库负荷。但 Redis 的内存用量会相应增加。" },
      ] },
    ],
  },
};
