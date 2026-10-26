# لوحة الأدمن

الواجهة الجديدة موجودة في `apps/admin/ui` وهي React. خدمة الأدمن في `apps/admin/src` مكتوبة بـRust وتتولى شاشة الدخول والجلسات وCSRF، وتخدم ملفات React المبنية وتمرر طلبات `/api/admin/*` إلى خدمة الـAPI الموجودة في `services/api`. لم يتغير كود الـAPI.

عند فتح `http://localhost:3020/` بدون جلسة، يحوّلك السيرفر إلى `/login`. يقبل تسجيل الدخول اسم المستخدم أو البريد الإلكتروني مع كلمة المرور، ويعرض CAPTCHA أو MFA عند طلبهما من الـAPI؛ ويظل OAuth متاحاً كطريقة بديلة. لا تُنشأ الجلسة إلا بعد أن يؤكد الـAPI صلاحية `admin:authenticate`. تسجيل الخروج يرسل طلب `POST` لإبطال رمز الـAPI ويمسح الجلسة. إذا رُفضت الجلسة تُمسح ويعود المتصفح إلى الدخول.

## المنافذ والتشغيل المحلي

شغّل Docker Desktop أولاً، ثم افتح نافذتين PowerShell من جذر المشروع. استخدم Vite لتشغيل كود React مباشرة مع التحديث الفوري، وخدمات Rust والـAPI كـbackend.

**1. الـbackend** — يشغّل خدمات Rust والـAPI والـproxy وGateway، بما فيها خدمة الأدمن على `3020`:

```powershell
pnpm dev services api proxy gateway admin
```

**2. واجهة React** — تشغّل Vite على المنفذ الثابت `5173`:

```powershell
pnpm --filter sidra_admin dev:ui
```

افتح `http://localhost:5173/` لمعاينة واجهة React الحالية. Vite يمرّر تسجيل الدخول وطلبات الأدمن إلى خدمة Rust على `3020`، وهي تتحقق من الجلسة وتمرّر طلبات الـAPI إلى `8080`. استخدم `localhost` في العنوانين حتى تُرسل جلسة الدخول نفسها عبر المنفذين. إذا كانت خدمة الأدمن القديمة تستمع على `3020`، أوقف أمر Admin القديم ثم شغّل الـbackend مجدداً كي تُحمّل التعديلات؛ لا تشغّل نسختين على المنفذ نفسه. وإذا كانت خدمات الـAPI والـproxy والـGateway تعمل بالفعل، شغّل Admin وحده هكذا:

```powershell
pnpm dev admin
```

أوقف كل أمر بـ`Ctrl+C` في نافذته.

لو محتاج API للفحص من دون Gateway، استخدم `pnpm dev services api proxy`؛ تشغيل `pnpm dev api` وحده لا يشغّل خدمات Rust ولا الـproxy.

## التحقق

```powershell
pnpm --filter sidra_admin test:ui
pnpm --filter sidra_admin lint:ui
pnpm --filter sidra_admin build:ui
cargo test --manifest-path apps/admin/Cargo.toml
```

صفحات لوحة الأدمن موجودة في `apps/admin/ui/src/routes`، وخريطة القائمة والصلاحيات في `apps/admin/ui/src/components/console/nav.ts`. تفاصيل المستخدم والسيرفر تتضمن أيضاً التقارير والأرشيفات وسجلات الإدارة والرسائل والتطبيقات المرتبطة. صفحات الداشبورد القديمة وقوالبها وHTMX حُذفت؛ Rust ما زال مسؤولاً عن OAuth والجلسات وCSRF وتمرير طلبات API، ويعرض صفحة تسجيل دخول بسيطة فقط قبل فتح لوحة React.
