# لوحة الأدمن

الواجهة الجديدة موجودة في `apps/admin/ui` وهي React. خدمة الأدمن في `apps/admin/src` مكتوبة بـRust وتتولى شاشة الدخول والجلسات وCSRF، وتخدم ملفات React المبنية وتمرر طلبات `/api/admin/*` إلى خدمة الـAPI الموجودة في `services/api`. لم يتغير كود الـAPI.

عند فتح `http://localhost:3020/` بدون جلسة، يحوّلك السيرفر إلى `/login`. يقبل تسجيل الدخول اسم المستخدم أو البريد الإلكتروني مع كلمة المرور، ويعرض CAPTCHA أو MFA عند طلبهما من الـAPI؛ ويظل OAuth متاحاً كطريقة بديلة. لا تُنشأ الجلسة إلا بعد أن يؤكد الـAPI صلاحية `admin:authenticate`. تسجيل الخروج يرسل طلب `POST` لإبطال رمز الـAPI ويمسح الجلسة. إذا رُفضت الجلسة تُمسح ويعود المتصفح إلى الدخول.

## المنافذ والتشغيل المحلي

شغّل `pnpm dev:setup` مرة واحدة من نسخة Windows لنقل نسخة العمل إلى Debian على WSL2 وتجهيز الاعتماديات. افتح نسخة WSL في محررك، ثم استخدم طرفيتين من جذر `~/projects/sidra`:

**1. المنصة** — تشغّل الاعتماديات المشتركة وواجهة الويب:

```sh
pnpm dev:frontend
```

**2. لوحة الأدمن** — تشغّل واجهة React على `3020` وخدمة الجلسات الداخلية على `3021`:

```sh
pnpm dev:admin
```

افتح `http://localhost:3020/`. Vite يمرّر تسجيل الدخول وطلبات الأدمن إلى خدمة Rust على `3021`، وهي تتحقق من الجلسة وتمرّر طلبات الـAPI إلى `8080`. الأوامر تستخدم وحدات systemd مشتركة داخل WSL، لذلك لا تبدأ نسخاً مكررة من الخدمات المشتركة. استخدم `pnpm dev:status` لعرض الحالة و`pnpm dev:stop` لإيقاف عمليات التطبيق؛ تظل قواعد البيانات والبنية المحلية شغالة لتسريع الجلسة التالية.

لو محتاج API للفحص من دون واجهات، استخدم `pnpm dev:backend`؛ يشغّل API والـproxy وGateway وخدمات Rust مع البنية المحلية.

## التحقق

```powershell
pnpm dev:setup
pnpm dev:frontend
pnpm dev:admin
pnpm dev:status
pnpm dev:stop
pnpm --filter sidra_admin test:ui
pnpm --filter sidra_admin lint:ui
pnpm --filter sidra_admin build:ui
cargo test --manifest-path apps/admin/Cargo.toml
```

صفحات لوحة الأدمن موجودة في `apps/admin/ui/src/routes`، وخريطة القائمة والصلاحيات في `apps/admin/ui/src/components/console/nav.ts`. تفاصيل المستخدم والسيرفر تتضمن أيضاً التقارير والأرشيفات وسجلات الإدارة والرسائل والتطبيقات المرتبطة. صفحات الداشبورد القديمة وقوالبها وHTMX حُذفت؛ Rust ما زال مسؤولاً عن OAuth والجلسات وCSRF وتمرير طلبات API، ويعرض صفحة تسجيل دخول بسيطة فقط قبل فتح لوحة React.
