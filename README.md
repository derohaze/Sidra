<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/static/marketing/branding/logo-white.svg">
    <img src="./assets/static/marketing/branding/logo-color.svg" alt="Sidra logo" width="400">
  </picture>
</p>

# Sidra

## التشغيل المحلي للتطوير

أول مرة، من نسخة Windows الحالية شغّل:

```powershell
pnpm dev:setup
```

ينشئ الإعداد نسخة العمل النشطة في `~/projects/sidra` داخل Debian على WSL2، ويجهز أدواتها وخدماتها المحلية مرة واحدة. اترك `D:\Haze\sidra` كنسخة محفوظة، وافتح نسخة WSL في محررك عبر تكامل WSL حتى يراقب Rspack ملفات Linux مباشرة. تظل البيانات داخل `.sidra/dev`، ويبدأ LiveKit مع تشغيل الواجهة أو الملف الكامل فقط.

في طرفيتين داخل نسخة WSL شغّل:

```sh
pnpm dev:frontend
```

```sh
pnpm dev:admin
```

منصة SIDRA متاحة على `http://localhost:8088` ولوحة الأدمن React على `http://localhost:3020`. الأمران يعيدان استخدام خدمات backend والبنية الموجودة. التشغيل لا يفتح Docker Desktop ولا يبني نسخة production؛ أول إعداد فقط يثبت الأدوات والاعتماديات.

| الخدمة | العنوان المحلي الافتراضي |
| --- | --- |
| المنصة عبر الـproxy | http://localhost:8088 |
| واجهة الأدمن React | http://localhost:3020 |
| خدمة الأدمن والجلسات | http://localhost:3021 (داخلية) |
| API مباشرة | http://localhost:8080 |
| gateway | http://localhost:8771 |
| media proxy | http://localhost:8082 |
| app proxy | http://localhost:8773 |
| Mailpit لمعاينة البريد | http://localhost:8088/devmail/ |
| PostgreSQL / Valkey / NATS | 5432 / 16379 / 4222 |
| Meilisearch / LiveKit / تخزين S3 المحلي | 7700 / 7880 / 8333 |

استخدم `localhost` للأدمن حتى تتشارك الواجهة وخدمة الجلسات ملفات الارتباط. المنصة هي الصفحة الرئيسية على 8088؛ لا يتطلب التشغيل صفحة landing. `pnpm dev:stop` يوقف عمليات التطبيق ويترك البنية المحلية عاملة، و`pnpm dev:infra:stop` يوقف البنية مع الاحتفاظ بملفاتها.

أوامر التطوير اليومية:

```powershell
pnpm dev:backend        # backend وخدماته
pnpm dev:full           # كل خدمات التطوير، بما فيها LiveKit
pnpm dev:status         # الحالة والمنافذ والصحة
pnpm dev:stop           # إيقاف عمليات SIDRA المدارة
pnpm dev:infra:status   # حالة البنية المحلية
pnpm dev:infra:stop     # إيقاف البنية المحلية
```

## الخريطة التقنية

```mermaid
flowchart LR
  subgraph Clients[التطبيقات]
    Web["Web<br/>TypeScript · React"]
    Desktop["Desktop<br/>Electron · واجهة مشتركة مع Web"]
    Admin["لوحة الإدارة<br/>React · Vite · Rust sessions"]
  end

  subgraph Backend[الخلفية]
    API["API و Workers<br/>Node.js · TypeScript · Hono"]
    RustServices["خدمات مستقلة<br/>Rust · Tokio · Axum"]
    Gateway["Realtime Gateway<br/>Erlang/OTP · Cowboy"]
  end

  subgraph Data[البيانات والبنية]
    PostgreSQL["PostgreSQL<br/>قاعدة البيانات الافتراضية"]
    Scylla["Cassandra / ScyllaDB<br/>مسار تخزين بديل"]
    Valkey["Valkey<br/>تخزين مؤقت و Key-Value"]
    NATS["NATS JetStream<br/>رسائل بين الخدمات"]
    Search["Meilisearch<br/>يدعم أيضاً Elasticsearch"]
    Objects["SeaweedFS · S3<br/>ملفات ومرفقات"]
    LiveKit["LiveKit<br/>صوت وفيديو"]
  end

  Web --> API
  Desktop --> API
  Admin --> API
  Web --> Gateway
  Desktop --> Gateway
  API <--> NATS
  RustServices <--> NATS
  Gateway <--> NATS
  API --> PostgreSQL
  RustServices --> PostgreSQL
  API -. بديل .-> Scylla
  API --> Valkey
  API --> Search
  API --> Objects
  Web --> LiveKit
```

## التطبيقات والواجهة

- **الويب:** TypeScript وReact وHTML/CSS، مع Rspack للبناء وMobX لإدارة الحالة.
- **سطح المكتب:** Electron وTypeScript؛ يعيد استخدام واجهة الويب ويضم وحدات أصلية بـRust.
- **لوحة الإدارة:** React وVite للواجهة، وRust وAxum للجلسات وCSRF وتمرير طلبات API.
- **موقع التوثيق:** Astro وStarlight وMDX.

## الخلفية والخدمات

- **API والمهام الخلفية:** Node.js وTypeScript وHono.
- **الخدمات المستقلة:** Rust وTokio وAxum؛ تشمل الرسائل والمستخدمين والإشعارات والوسائط والصور المتحركة ومعاينة الروابط.
- **الاتصال الفوري:** Erlang/OTP وCowboy للـRealtime Gateway.
- **الصوت والفيديو:** LiveKit، مع مكتبة LiveKit للويب.

## قواعد البيانات والبنية

- **PostgreSQL:** قاعدة البيانات الافتراضية في إعدادات النشر.
- **Cassandra / ScyllaDB:** مسار تخزين بديل تدعمه بعض الخدمات.
- **Valkey:** تخزين مؤقت وبيانات Key-Value.
- **NATS JetStream:** تمرير الرسائل بين الخدمات.
- **Meilisearch:** محرك البحث الافتراضي في إعدادات النشر، مع دعم Elasticsearch أيضاً.
- **SeaweedFS عبر S3:** تخزين الملفات والمرفقات.

## مكتبات وتقنيات مشتركة

React، MobX، Hono، Zod، Axum، Tokio، Maud، Tailwind CSS، LiveKit، Lingui، Protocol Buffers.
