# VoltGrid Battery POS — cPanel Static Hosting Guide (Node.js ছাড়া ডেপ্লয় + রিয়েল-টাইম ক্লাউড সিংক)

এই অ্যাপ্লিকেশনটিকে **Firebase Firestore Real-Time Cloud Sync** সহ Static Web App হিসেবে তৈরি করা হয়েছে। ফলে cPanel-এ কোনো **Node.js App বা টার্মিনাল সেটআপ করার প্রয়োজন নেই**, এবং যেকোনো ডিভাইস (কম্পিউটার, মোবাইল, ব্রাউজার) থেকে সাথে সাথে রিয়েল-টাইম ডাটা সিংক হয়!

---

## cPanel-এ ডেপ্লয় করার সহজ নিয়ম:

### ধাপ ১: cPanel File Manager-এ আপলোড ও এক্সট্রাক্ট
1. cPanel এ প্রবেশ করে **File Manager** ওপেন করুন।
2. আপনার ডোমেইনের ফোল্ডারে যান (যেমন: **`forhadbattery.orsit.xyz`** বা `public_html`)।
3. **`forhadbattery_cpanel_deploy.zip`** ফাইলটি আপলোড করে সরাসরি সেখানে **Extract** করুন (ভেতরে `.htaccess`, `index.html`, `manifest.webmanifest`, `sw.js`, `assets/`, `src/assets/images/` সব ফাইল সরাসরি রুট ফোল্ডারে চলে আসবে)।

### ধাপ ২: ব্যবহার শুরু করুন
- আপনার ডোমেইনে (`forhadbattery.orsit.xyz`) ভিজিট করুন।
- সরাসরি **USER LOGIN** ফর্মে POS ইউজারনেম: **`admin`** এবং পাসওয়ার্ড: **`admin`** লিখে লগইন করুন (কোনো অতিরিক্ত Firebase Sign-in Method সেটআপ প্রয়োজন নেই)।
- এডমিন প্যানেল থেকে তৈরি করা যেকোনো ইউজার দিয়ে মোবাইল বা কম্পিউটার থেকে লগইন করলেই সকল ডাটা সাথে সাথে রিয়েল-টাইমে সিংক ও আপডেট হবে।
