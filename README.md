<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/static/marketing/branding/logo-white.svg">
    <img src="./assets/static/marketing/branding/logo-color.svg" alt="Sidra logo" width="400">
  </picture>
</p>

# Sidra

## التشغيل المحلي للتطوير

على Windows ثبّت Node.js وpnpm وDocker Desktop. يشغّل الأمر Docker Desktop إذا لم يكن المحرك يعمل بالفعل. من جذر المشروع:

```powershell
pnpm dev
```

الأمر يشغّل حاويات بيئة التطوير والبنية، ثم الـAPI والخدمات والـgateway والـproxy وواجهة المنصة وخدمة الأدمن وواجهة React. ينتظر جاهزية الخدمات، يطبع روابطها، ثم يفتح تطبيق Sidra Desktop على Windows. الاعتماديات تُجهّز عند الحاجة وتُعاد الاستفادة منها في التشغيلات التالية؛ أول تشغيل قد يستغرق وقتاً لبناء صورة بيئة التطوير وبناء الخدمات. أبقِ الطرفية مفتوحة وأوقف عمليات التطوير بـ`Ctrl+C`. بيانات PostgreSQL وNATS والبحث محفوظة في Docker volumes.

| الخدمة | العنوان المحلي الافتراضي |
| --- | --- |
| المنصة عبر الـproxy | http://localhost:8088 |
| واجهة الأدمن React | http://localhost:5173 |
| خدمة الأدمن والجلسات | http://localhost:3020 |
| API مباشرة | http://localhost:8080 |
| واجهة المنصة التطويرية | http://localhost:3000 |
| gateway | http://localhost:8771 |
| media proxy | http://localhost:8082 |
| app proxy | http://localhost:8773 |
| Mailpit لمعاينة البريد | http://localhost:8088/devmail/ |
| PostgreSQL / Valkey / NATS | 5432 / 16379 / 4222 |
| Meilisearch / LiveKit / تخزين S3 المحلي | 7700 / 7880 / 3900 |

استخدم `localhost` للأدمن حتى تتشارك الواجهة وخدمة الجلسات ملفات الارتباط. المنصة هي الصفحة الرئيسية على 8088؛ لا يتطلب التشغيل صفحة landing.

يمكن تشغيل مكونات بعينها في طرفيات منفصلة، بشرط تشغيل اعتمادياتها أولاً وتجنّب تشغيل نسختين على المنفذ نفسه:

```powershell
pnpm dev:infra:start    # إنشاء وتشغيل خدمات البنية
pnpm dev:infra:status   # حالة خدمات البنية
pnpm dev:infra:stop     # إيقاف خدمات البنية دون حذف البيانات
pnpm dev:services       # خدمات Rust
pnpm dev:api            # API فقط
pnpm dev:gateway        # gateway واحد
pnpm dev:proxy          # الـproxy العام
pnpm dev:platform       # واجهة المنصة وapp proxy
pnpm dev:admin          # خدمة الأدمن وواجهة React
pnpm dev worker         # العامل الخلفي
pnpm dev media push     # خدمة الوسائط والإشعارات
```

## الخريطة التقنية

```mermaid
flowchart LR
  subgraph Clients[التطبيقات]
    Web["Web<br/>TypeScript · React"]
    Desktop["Desktop<br/>Electron · واجهة مشتركة مع Web"]
    Admin["لوحة الإدارة<br/>Rust · Axum · Maud · Tailwind CSS"]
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
- **لوحة الإدارة:** Rust وAxum وMaud، مع Tailwind CSS للتنسيق.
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
