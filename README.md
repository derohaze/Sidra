<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/static/marketing/branding/logo-white.svg">
    <img src="./assets/static/marketing/branding/logo-color.svg" alt="Sidra logo" width="400">
  </picture>
</p>

# Sidra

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
