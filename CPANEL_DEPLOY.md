# VoltGrid Battery POS — cPanel Deployment Guide (GitHub থেকে ডেপ্লয়)

এই অ্যাপ্লিকেশনটি **Full-Stack Node.js + Express + React** অ্যাপ, তাই এটি cPanel-এর **Setup Node.js App** ফিচার দিয়ে খুব সহজে ডেপ্লয় করা যায়।

---

## পদ্ধতি ১: GitHub থেকে ডাউনলোড / Git Clone করে সরাসরি cPanel-এ ডেপ্লয় (সবচেয়ে সহজ)

### ধাপ ১: কোড আপলোড বা Git Clone
1. GitHub থেকে প্রজেক্টের কোড **Download ZIP** করে নিন (অথবা cPanel Terminal থেকে `git clone <your-repo-url>` করুন)।
2. cPanel **File Manager**-এ গিয়ে একটি ফোল্ডার তৈরি করুন (যেমন: `/home/আপনার_ইউজারনেম/voltgrid-pos`) এবং ZIP ফাইলটি সেখানে **Extract** করুন (লক্ষ্য রাখুন যেন ফোল্ডারের ভেতরে `package.json`, `server.ts`, `src/` সরাসরি থাকে)।

> **টিপস:** `public_html`-এর ভেতরে সোর্স কোড না রেখে `/home/username/voltgrid-pos` ফোল্ডারে রাখাই নিরাপদ।

### ধাপ ২: cPanel-এ Node.js App তৈরি করা
1. cPanel-এ **Software -> Setup Node.js App** ওপেন করুন এবং **Create Application** ক্লিক করুন:
   - **Node.js version:** `20.x` (অথবা `18.18+` / `22.x`)
   - **Application mode:** `Production`
   - **Application root:** `voltgrid-pos` (আপনার ফোল্ডারের নাম)
   - **Application URL:** আপনার ডোমেইন বা সাব-ডোমেইন (যেমন `pos.yourdomain.com` বা `yourdomain.com`)
   - **Application startup file:** `server.cjs`
2. **Environment variables** সেকশনে নিচের ভেরিয়েবলগুলো যোগ করুন (**Add Variable**):
   - `NODE_ENV` = `production`
   - `SESSION_SECRET` = যেকোনো লম্বা র‍্যান্ডম টেক্সট (কমপক্ষে ১৬ অক্ষর, যেমন `voltgrid_pos_secret_key_2026_987654`)
   - `DATA_DIR` = `/home/আপনার_ইউজারনেম/voltgrid-data` *(ঐচ্ছিক, তবে এটি দিলে ভবিষ্যতে কোড আপডেট করলেও আপনার ডাটাবেজ `pos-store.json` সম্পূর্ণ সুরক্ষিত থাকবে)*
   - *(ঐচ্ছিক)* `ADMIN_USERNAME` = `admin` এবং `ADMIN_PASSWORD` = আপনার পছন্দের পাসওয়ার্ড (না দিলে প্রথমবার ব্রাউজারে ঢুকেই পাসওয়ার্ড সেট করতে পারবেন)
3. **Create** বাটনে ক্লিক করুন।

### ধাপ ৩: Dependency ইনস্টল এবং Build করা
1. একই পেইজে উপরে দেখতে পাবেন: `Enter to the virtual environment. To enter to virtual environment, run the command:` — পাশে থাকা কমান্ডটি কপি করুন।
2. cPanel **Terminal**-এ গিয়ে ওই কমান্ডটি পেস্ট করে Enter দিন, তারপর নিচের কমান্ড দুইটি চালান:
   ```bash
   npm install --include=dev
   npm run build
   ```
   *(এতে `dist/` ফোল্ডার এবং cPanel-এর জন্য `server.cjs` ফাইল তৈরি হয়ে যাবে।)*
3. পুনরায় **Setup Node.js App** পেইজে ফিরে এসে **Restart** বাটনে ক্লিক করুন।

---

## পদ্ধতি ২: যদি আপনার cPanel-এ Terminal না থাকে (কম্পিউটার থেকে Build করে আপলোড)

1. আপনার কম্পিউটারে GitHub থেকে কোড ডাউনলোড করে টার্মিনালে চালান:
   ```bash
   npm install
   npm run build
   ```
2. এবার সম্পূর্ণ ফোল্ডারটি (`dist/`, `server.cjs`, `package.json`, `package-lock.json`, `public/`, `.env.example` সহ) ZIP করে cPanel File Manager-এ `voltgrid-pos` ফোল্ডারে Extract করুন (`node_modules/` আপলোড করার দরকার নেই)।
3. **Setup Node.js App**-এ startup file হিসেবে `server.cjs` দিয়ে App Create করুন এবং **Run NPM Install** বাটনে ক্লিক করে **Restart** দিন।

---

## ডোমেইন ও SSL চেক
- ডেপ্লয় করার পর আপনার ডোমেইনে ভিজিট করুন এবং `/api/health` চেক করলে `{ "ok": true, "status": "healthy" }` দেখতে পাবেন।
- প্রথমবার ভিজিট করলে Admin অ্যাকাউন্ট সেটআপ স্ক্রিন আসবে (অথবা `.env`-তে সেট করা ইউজারনেম/পাসওয়ার্ড দিয়ে লগইন করুন)।
- আপনার সকল ডাটা (`products`, `customers`, `sales`, `challans`, `users`) `DATA_DIR/pos-store.json`-এ সংরক্ষিত থাকে এবং Admin Panel থেকে যেকোনো সময় JSON ব্যাকআপ ডাউনলোড করা যায়।
