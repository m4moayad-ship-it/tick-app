/**
 * ترجمة نصوص حزم القطاعات للغات العمالة: الأردو والبنغالية والإندونيسية.
 * المفتاح هو النص الإنجليزي في packs.ts، والقيمة [ur, bn, id]. اختبار packs-i18n.test.ts يفرض
 * أن لكل نص في الحزم ترجمته هنا، فالحزمة الجديدة لا تُضاف بلا ترجمة.
 */
type Trio = readonly [ur: string, bn: string, id: string];

export const PACK_WORKER_TEXT: Record<string, Trio> = {
  // ── المطابخ والتموين ──
  'Fridge temperature check': [
    'فریج کے درجہ حرارت کی جانچ',
    'ফ্রিজের তাপমাত্রা পরীক্ষা',
    'Cek suhu kulkas',
  ],
  'Read the fridge temperatures': [
    'فریجوں کا درجہ حرارت پڑھیں',
    'ফ্রিজগুলোর তাপমাত্রা পড়ুন',
    'Baca suhu kulkas',
  ],
  'Open each fridge briefly and read the inside thermometer.': [
    'ہر فریج تھوڑی دیر کھولیں اور اندر کا تھرمامیٹر پڑھیں۔',
    'প্রতিটি ফ্রিজ অল্প সময়ের জন্য খুলে ভেতরের থার্মোমিটার পড়ুন।',
    'Buka setiap kulkas sebentar dan baca termometer di dalamnya.',
  ],
  'Photograph the thermometer clearly': [
    'تھرمامیٹر کی صاف تصویر لیں',
    'থার্মোমিটারের স্পষ্ট ছবি তুলুন',
    'Foto termometer dengan jelas',
  ],
  'Fridge 1': ['فریج 1', 'ফ্রিজ ১', 'Kulkas 1'],
  'Fridge 2': ['فریج 2', 'ফ্রিজ ২', 'Kulkas 2'],
  Freezer: ['فریزر', 'ফ্রিজার', 'Freezer'],
  'Kitchen opening': ['کچن کھولنا', 'রান্নাঘর খোলা', 'Pembukaan dapur'],
  'Kitchen clean and ready': [
    'کچن صاف اور تیار',
    'রান্নাঘর পরিষ্কার ও প্রস্তুত',
    'Dapur bersih dan siap',
  ],
  'Safety walk': ['حفاظتی چکر', 'নিরাপত্তা পরিদর্শন', 'Keliling keselamatan'],
  Check: ['جانچ', 'পরীক্ষা', 'Periksa'],
  'No gas leak': ['گیس لیک نہیں', 'গ্যাস লিক নেই', 'Tidak ada kebocoran gas'],
  'Extinguisher in place': [
    'آگ بجھانے والا آلہ اپنی جگہ پر',
    'অগ্নিনির্বাপক যন্ত্র জায়গামতো আছে',
    'Pemadam api ada di tempatnya',
  ],
  'Hand-wash sink stocked': [
    'ہاتھ دھونے کا سنک تیار ہے',
    'হাত ধোয়ার বেসিনে সব আছে',
    'Wastafel cuci tangan lengkap',
  ],
  'Switch on the equipment': ['آلات چالو کریں', 'যন্ত্রপাতি চালু করুন', 'Nyalakan peralatan'],
  'Meal delivery with signature': [
    'دستخط کے ساتھ کھانے کی ترسیل',
    'স্বাক্ষরসহ খাবার পৌঁছানো',
    'Pengantaran makanan dengan tanda tangan',
  ],
  meal: ['کھانا', 'খাবার', 'porsi'],
  'Load the boxes': ['ڈبے لوڈ کریں', 'বাক্সগুলো তুলুন', 'Muat kotak-kotak'],
  'Hand over and get a signature': [
    'حوالے کریں اور دستخط لیں',
    'হস্তান্তর করে স্বাক্ষর নিন',
    'Serahkan dan minta tanda tangan',
  ],
  'Meals handed over': ['حوالے کیے گئے کھانے', 'হস্তান্তর করা খাবার', 'Makanan yang diserahkan'],
  'Meal temperature': ['کھانے کا درجہ حرارت', 'খাবারের তাপমাত্রা', 'Suhu makanan'],
  "Receiver's signature": ['وصول کنندہ کے دستخط', 'গ্রহীতার স্বাক্ষর', 'Tanda tangan penerima'],
  // ── التشغيل والصيانة الميدانية ──
  'Permit to work': ['کام کا اجازت نامہ', 'কাজের অনুমতিপত্র', 'Izin kerja'],
  'Isolation and PPE': [
    'بجلی بند کرنا اور حفاظتی سامان',
    'বিচ্ছিন্নকরণ ও সুরক্ষা সরঞ্জাম',
    'Isolasi dan APD',
  ],
  Helmet: ['ہیلمٹ', 'হেলমেট', 'Helm'],
  'Hi-vis vest': ['چمکدار جیکٹ', 'উজ্জ্বল রঙের ভেস্ট', 'Rompi reflektif'],
  'Power isolated and locked out': [
    'بجلی بند اور تالا لگا ہوا',
    'বিদ্যুৎ বিচ্ছিন্ন ও তালাবদ্ধ',
    'Listrik diputus dan dikunci',
  ],
  "Supervisor's signature": [
    'سپروائزر کے دستخط',
    'সুপারভাইজারের স্বাক্ষর',
    'Tanda tangan supervisor',
  ],
  'Monthly preventive maintenance': [
    'ماہانہ حفاظتی دیکھ بھال',
    'মাসিক প্রতিরোধমূলক রক্ষণাবেক্ষণ',
    'Perawatan pencegahan bulanan',
  ],
  'Photo of the equipment before starting': [
    'شروع کرنے سے پہلے آلے کی تصویر',
    'শুরুর আগে যন্ত্রের ছবি',
    'Foto peralatan sebelum mulai',
  ],
  'Inspect and lubricate': [
    'معائنہ کریں اور تیل ڈالیں',
    'পরিদর্শন করে তেল দিন',
    'Periksa dan lumasi',
  ],
  'Record the readings': ['ریڈنگ لکھیں', 'রিডিং লিখে রাখুন', 'Catat hasil pembacaan'],
  Vibration: ['تھرتھراہٹ', 'কম্পন', 'Getaran'],
  'Motor temperature': ['موٹر کا درجہ حرارت', 'মোটরের তাপমাত্রা', 'Suhu motor'],
  'Shift handover': ['شفٹ کی حوالگی', 'শিফট হস্তান্তর', 'Serah terima shift'],
  'Record the site status': ['جگہ کی حالت لکھیں', 'জায়গার অবস্থা লিখুন', 'Catat kondisi lokasi'],
  'Notes for the next shift': [
    'اگلی شفٹ کے لیے نوٹس',
    'পরের শিফটের জন্য নোট',
    'Catatan untuk shift berikutnya',
  ],
  'Incoming signature': [
    'آنے والے کے دستخط',
    'আগত কর্মীর স্বাক্ষর',
    'Tanda tangan petugas berikutnya',
  ],
  // ── النظافة وإدارة المرافق ──
  'Cleaning round': ['صفائی کا چکر', 'পরিষ্কারের রাউন্ড', 'Putaran kebersihan'],
  'Entrance and reception': [
    'داخلہ اور استقبالیہ',
    'প্রবেশপথ ও অভ্যর্থনা',
    'Pintu masuk dan resepsionis',
  ],
  'Wide photo after cleaning': [
    'صفائی کے بعد پوری جگہ کی تصویر',
    'পরিষ্কারের পর পুরো জায়গার ছবি',
    'Foto luas setelah dibersihkan',
  ],
  Corridors: ['راہداریاں', 'করিডোর', 'Koridor'],
  'Meeting rooms': ['میٹنگ روم', 'মিটিং রুম', 'Ruang rapat'],
  'Washroom check': ['واش روم کی جانچ', 'ওয়াশরুম পরীক্ষা', 'Cek toilet'],
  'Check and photograph': ['جانچیں اور تصویر لیں', 'পরীক্ষা করে ছবি তুলুন', 'Periksa dan foto'],
  'Stocked and clean': ['سامان پورا اور صاف', 'সব আছে ও পরিষ্কার', 'Lengkap dan bersih'],
  Soap: ['صابن', 'সাবান', 'Sabun'],
  'Paper towels': ['کاغذی تولیے', 'পেপার টাওয়েল', 'Tisu tangan'],
  'Floor dry': ['فرش خشک', 'মেঝে শুকনো', 'Lantai kering'],
  'No odour': ['بو نہیں', 'দুর্গন্ধ নেই', 'Tidak berbau'],
  'Overall state': ['مجموعی حالت', 'সার্বিক অবস্থা', 'Kondisi umum'],
  Good: ['اچھی', 'ভালো', 'Baik'],
  Fair: ['ٹھیک', 'মোটামুটি', 'Cukup'],
  'Needs cleaning': ['صفائی کی ضرورت', 'পরিষ্কার করা দরকার', 'Perlu dibersihkan'],
  'Consumables refill': [
    'استعمال کی اشیاء بھرنا',
    'ব্যবহার্য জিনিস পূরণ',
    'Isi ulang bahan habis pakai',
  ],
  'Refill and record quantities': [
    'بھریں اور مقدار لکھیں',
    'পূরণ করে পরিমাণ লিখুন',
    'Isi ulang dan catat jumlahnya',
  ],
  'Paper towel packs': ['کاغذی تولیوں کے پیکٹ', 'পেপার টাওয়েলের প্যাকেট', 'Bungkus tisu tangan'],
  'Bin bags': ['کوڑے کے تھیلے', 'ময়লার ব্যাগ', 'Kantong sampah'],
  'Weekly deep clean': [
    'ہفتہ وار گہری صفائی',
    'সাপ্তাহিক গভীর পরিষ্কার',
    'Pembersihan menyeluruh mingguan',
  ],
  'Area closed off with a sign': [
    'جگہ نشان لگا کر بند',
    'চিহ্ন দিয়ে জায়গা বন্ধ',
    'Area ditutup dengan tanda',
  ],
  'Move the loose furniture': [
    'ہلکا فرنیچر ہٹائیں',
    'সরানো যায় এমন আসবাব সরান',
    'Pindahkan perabot yang bisa dipindah',
  ],
  'Machine-clean the floors': [
    'مشین سے فرش صاف کریں',
    'মেশিন দিয়ে মেঝে পরিষ্কার করুন',
    'Bersihkan lantai dengan mesin',
  ],
  'Put back and reopen the area': [
    'سامان واپس رکھیں اور جگہ کھولیں',
    'জিনিস ফিরিয়ে রেখে জায়গা খুলে দিন',
    'Kembalikan barang dan buka area',
  ],
  // ── المكاتب والإدارة ──
  'Daily team follow-up': ['ٹیم کی روزانہ پیروی', 'দলের দৈনিক ফলো-আপ', 'Tindak lanjut tim harian'],
  "Review today's tasks and priorities": [
    'آج کے کام اور ترجیحات دیکھیں',
    'আজকের কাজ ও অগ্রাধিকার দেখুন',
    'Tinjau tugas dan prioritas hari ini',
  ],
  Reviewed: ['دیکھ لیا', 'দেখা হয়েছে', 'Sudah ditinjau'],
  'Incoming requests': ['آنے والی درخواستیں', 'আসা অনুরোধ', 'Permintaan masuk'],
  'Due today': ['آج کے لیے', 'আজকের মধ্যে', 'Jatuh tempo hari ini'],
  "Yesterday's late items": [
    'کل کے تاخیر والے کام',
    'গতকালের দেরি হওয়া কাজ',
    'Pekerjaan kemarin yang terlambat',
  ],
  'Note what is holding work up': [
    'لکھیں کہ کام کیوں رکا ہے',
    'কাজ কেন আটকে আছে লিখুন',
    'Catat apa yang menghambat pekerjaan',
  ],
  'Blockers (if any)': ['رکاوٹیں (اگر ہوں)', 'বাধা (যদি থাকে)', 'Hambatan (jika ada)'],
  'Request and approval': ['درخواست اور منظوری', 'অনুরোধ ও অনুমোদন', 'Permintaan dan persetujuan'],
  'Prepare the request and attachments': [
    'درخواست اور منسلکات تیار کریں',
    'অনুরোধ ও সংযুক্তি প্রস্তুত করুন',
    'Siapkan permintaan dan lampirannya',
  ],
  'Photograph the signed document': [
    'دستخط شدہ کاغذ کی تصویر لیں',
    'স্বাক্ষরিত কাগজের ছবি তুলুন',
    'Foto dokumen yang sudah ditandatangani',
  ],
  'Hand it to the approver': [
    'منظوری دینے والے کو دیں',
    'অনুমোদনকারীর হাতে দিন',
    'Serahkan ke pemberi persetujuan',
  ],
  'Receipt signature': ['وصولی کے دستخط', 'প্রাপ্তির স্বাক্ষর', 'Tanda tangan tanda terima'],
  'Meeting preparation': ['میٹنگ کی تیاری', 'মিটিংয়ের প্রস্তুতি', 'Persiapan rapat'],
  'Room booked': ['کمرہ بک ہے', 'রুম বুক করা আছে', 'Ruangan sudah dipesan'],
  'Set up the room and screen': [
    'کمرہ اور اسکرین تیار کریں',
    'রুম ও স্ক্রিন প্রস্তুত করুন',
    'Siapkan ruangan dan layar',
  ],
  Ready: ['تیار', 'প্রস্তুত', 'Siap'],
  'Screen works': ['اسکرین چل رہی ہے', 'স্ক্রিন কাজ করছে', 'Layar berfungsi'],
  'Agenda printed': ['ایجنڈا پرنٹ ہو گیا', 'আলোচ্যসূচি ছাপা হয়েছে', 'Agenda sudah dicetak'],
  'Water and refreshments': ['پانی اور ریفریشمنٹ', 'পানি ও নাস্তা', 'Air dan camilan'],
  'Photograph the ready room': [
    'تیار کمرے کی تصویر لیں',
    'প্রস্তুত রুমের ছবি তুলুন',
    'Foto ruangan yang sudah siap',
  ],
  'Work handover': ['کام کی حوالگی', 'কাজ হস্তান্তর', 'Serah terima pekerjaan'],
  'Write down what is pending and important': [
    'جو باقی اور اہم ہے لکھیں',
    'যা বাকি ও জরুরি তা লিখুন',
    'Tulis yang tertunda dan penting',
  ],
  'Handover notes': ['حوالگی کے نوٹس', 'হস্তান্তরের নোট', 'Catatan serah terima'],
  'Receiver signature': ['وصول کنندہ کے دستخط', 'গ্রহীতার স্বাক্ষর', 'Tanda tangan penerima'],
  Receiver: ['وصول کنندہ', 'গ্রহীতা', 'Penerima'],
  // ── فرق البرمجة ──
  Build: ['تیاری', 'তৈরি', 'Kerjakan'],
  'Do the work': ['کام کریں', 'কাজটি করুন', 'Kerjakan tugasnya'],
  'Ticket or branch': ['ٹکٹ یا برانچ', 'টিকিট বা ব্রাঞ্চ', 'Tiket atau branch'],
  'Run the tests': ['ٹیسٹ چلائیں', 'টেস্ট চালান', 'Jalankan pengujian'],
  Result: ['نتیجہ', 'ফলাফল', 'Hasil'],
  Passing: ['کامیاب', 'সফল', 'Lulus'],
  Failing: ['ناکام', 'ব্যর্থ', 'Gagal'],
  Review: ['جائزہ', 'পর্যালোচনা', 'Tinjauan'],
  'Review the change': ['تبدیلی کا جائزہ لیں', 'পরিবর্তনটি পর্যালোচনা করুন', 'Tinjau perubahannya'],
  'Works as asked': [
    'جیسا کہا گیا ویسا کام کرتا ہے',
    'যেমন চাওয়া হয়েছে তেমন কাজ করে',
    'Berfungsi sesuai permintaan',
  ],
  'Has tests': ['ٹیسٹ موجود ہیں', 'টেস্ট আছে', 'Ada pengujiannya'],
  'No secrets or holes': [
    'کوئی راز یا کمزوری نہیں',
    'কোনো গোপন তথ্য বা ফাঁক নেই',
    'Tidak ada rahasia atau celah',
  ],
  Decision: ['فیصلہ', 'সিদ্ধান্ত', 'Keputusan'],
  Approved: ['منظور', 'অনুমোদিত', 'Disetujui'],
  'Needs changes': ['تبدیلی کی ضرورت', 'পরিবর্তন দরকার', 'Perlu perubahan'],
  Release: ['جاری کرنا', 'প্রকাশ', 'Rilis'],
  'Release the update': ['اپ ڈیٹ جاری کریں', 'আপডেট প্রকাশ করুন', 'Rilis pembaruannya'],
  Version: ['ورژن', 'সংস্করণ', 'Versi'],
  'Check the service works': [
    'دیکھیں کہ سروس چل رہی ہے',
    'সেবাটি চলছে কিনা দেখুন',
    'Pastikan layanan berjalan',
  ],
  'A screenshot of the monitoring page': [
    'نگرانی کے صفحے کا اسکرین شاٹ',
    'মনিটরিং পাতার স্ক্রিনশট',
    'Tangkapan layar halaman pemantauan',
  ],
  'Incident report': ['واقعے کی رپورٹ', 'ঘটনার রিপোর্ট', 'Laporan insiden'],
  'Describe the fault and its impact': [
    'خرابی اور اس کا اثر بتائیں',
    'ত্রুটি ও এর প্রভাব লিখুন',
    'Jelaskan gangguan dan dampaknya',
  ],
  'A screenshot of the error': [
    'خرابی کا اسکرین شاٹ',
    'ত্রুটির স্ক্রিনশট',
    'Tangkapan layar galatnya',
  ],
  Impact: ['اثر', 'প্রভাব', 'Dampak'],
  Limited: ['محدود', 'সীমিত', 'Terbatas'],
  'Stops customers': ['گاہکوں کا کام رک جاتا ہے', 'গ্রাহকদের কাজ বন্ধ হয়', 'Pelanggan terhenti'],
  'Fix and confirm': ['ٹھیک کریں اور تصدیق کریں', 'ঠিক করে নিশ্চিত করুন', 'Perbaiki dan pastikan'],
  Cause: ['وجہ', 'কারণ', 'Penyebab'],
  // ── الشحن والتوصيل ──
  'Receive shipments': ['سامان وصول کریں', 'চালান গ্রহণ', 'Terima kiriman'],
  parcel: ['پارسل', 'পার্সেল', 'paket'],
  'Match the count to the waybill': [
    'گنتی کو بل سے ملائیں',
    'সংখ্যা চালানের কাগজের সাথে মিলান',
    'Cocokkan jumlah dengan surat jalan',
  ],
  Received: ['وصول ہوا', 'গ্রহণ করা হয়েছে', 'Diterima'],
  Damaged: ['خراب', 'ক্ষতিগ্রস্ত', 'Rusak'],
  'Photograph the shipment': ['سامان کی تصویر لیں', 'চালানের ছবি তুলুন', 'Foto kirimannya'],
  'Sort by route': ['راستے کے حساب سے ترتیب', 'রুট অনুযায়ী সাজানো', 'Sortir per rute'],
  'Sort the parcels onto routes': [
    'پارسلوں کو راستوں میں بانٹیں',
    'পার্সেলগুলো রুটে ভাগ করুন',
    'Pilah paket ke setiap rute',
  ],
  'Scan the shelf code': ['شیلف کا کوڈ اسکین کریں', 'তাকের কোড স্ক্যান করুন', 'Pindai kode rak'],
  'Check the parcels on hold': [
    'روکے گئے پارسل دیکھیں',
    'আটকে রাখা পার্সেল দেখুন',
    'Periksa paket yang ditahan',
  ],
  'On hold': ['روکا ہوا', 'আটকে রাখা', 'Ditahan'],
  'Load the vehicles': ['گاڑیاں لوڈ کریں', 'গাড়িতে মাল তুলুন', 'Muat kendaraan'],
  'Vehicle checked': ['گاڑی چیک کی گئی', 'গাড়ি পরীক্ষা করা হয়েছে', 'Kendaraan sudah diperiksa'],
  'Load in delivery order': [
    'ترسیل کی ترتیب سے لوڈ کریں',
    'ডেলিভারির ক্রম অনুযায়ী তুলুন',
    'Muat sesuai urutan pengantaran',
  ],
  'Photograph the load from the back': [
    'پیچھے سے سامان کی تصویر لیں',
    'পেছন থেকে মালের ছবি তুলুন',
    'Foto muatan dari belakang',
  ],
  'Close up and note the odometer': [
    'بند کریں اور میٹر کی ریڈنگ لکھیں',
    'বন্ধ করে মিটারের রিডিং লিখুন',
    'Tutup dan catat odometer',
  ],
  Odometer: ['میٹر ریڈنگ', 'ওডোমিটার', 'Odometer'],
  'Delivery with proof': ['ثبوت کے ساتھ ترسیل', 'প্রমাণসহ ডেলিভারি', 'Pengantaran dengan bukti'],
  'Hand over to the customer': ['گاہک کے حوالے کریں', 'গ্রাহকের হাতে দিন', 'Serahkan ke pelanggan'],
  'The parcel at the door': ['دروازے پر پارسل', 'দরজায় পার্সেল', 'Paket di depan pintu'],
  'Delivery location': ['ترسیل کی جگہ', 'ডেলিভারির স্থান', 'Lokasi pengantaran'],
  'Recipient signature': ['وصول کنندہ کے دستخط', 'প্রাপকের স্বাক্ষর', 'Tanda tangan penerima'],
  'Record undelivered parcels and why': [
    'نہ پہنچنے والے پارسل اور وجہ لکھیں',
    'যে পার্সেল পৌঁছায়নি ও কারণ লিখুন',
    'Catat paket yang tidak terkirim dan alasannya',
  ],
  Undelivered: ['نہیں پہنچا', 'পৌঁছায়নি', 'Tidak terkirim'],
  // ── المحطات والقطارات ──
  'Station opening': ['اسٹیشن کھولنا', 'স্টেশন খোলা', 'Pembukaan stasiun'],
  'Station clear and safe': [
    'اسٹیشن صاف اور محفوظ',
    'স্টেশন পরিষ্কার ও নিরাপদ',
    'Stasiun bersih dan aman',
  ],
  'Opening round': ['کھلنے کا چکر', 'খোলার রাউন্ড', 'Putaran pembukaan'],
  'Gates working': ['گیٹ کام کر رہے ہیں', 'গেট কাজ করছে', 'Gerbang berfungsi'],
  'Timetable screens on': [
    'ٹائم ٹیبل کی اسکرینیں چالو',
    'সময়সূচির স্ক্রিন চালু',
    'Layar jadwal menyala',
  ],
  'Emergency exits clear': [
    'ہنگامی راستے کھلے',
    'জরুরি বহির্গমন পথ খোলা',
    'Pintu darurat tidak terhalang',
  ],
  'Photograph the ready platform': [
    'تیار پلیٹ فارم کی تصویر لیں',
    'প্রস্তুত প্ল্যাটফর্মের ছবি তুলুন',
    'Foto peron yang sudah siap',
  ],
  'Work-point round': ['کام کے مقامات کا چکر', 'কাজের পয়েন্টের রাউন্ড', 'Putaran titik kerja'],
  'Scan each point code': [
    'ہر مقام کا کوڈ اسکین کریں',
    'প্রতিটি পয়েন্টের কোড স্ক্যান করুন',
    'Pindai kode setiap titik',
  ],
  'Point code': ['مقام کا کوڈ', 'পয়েন্টের কোড', 'Kode titik'],
  'Note any issues': [
    'کوئی مسئلہ ہو تو لکھیں',
    'কোনো সমস্যা থাকলে লিখুন',
    'Catat jika ada masalah',
  ],
  Notes: ['نوٹس', 'নোট', 'Catatan'],
  'Write down open items and problems': [
    'باقی کام اور مسائل لکھیں',
    'বাকি কাজ ও সমস্যা লিখুন',
    'Tulis pekerjaan tertunda dan masalah',
  ],
  'Open items': ['باقی کام', 'বাকি কাজ', 'Pekerjaan tertunda'],
  'Receiver confirmation': ['وصول کنندہ کی تصدیق', 'গ্রহীতার নিশ্চিতকরণ', 'Konfirmasi penerima'],
  'Fault report': ['خرابی کی رپورٹ', 'ত্রুটির রিপোর্ট', 'Laporan kerusakan'],
  'Photograph the fault and mark where': [
    'خرابی کی تصویر لیں اور جگہ بتائیں',
    'ত্রুটির ছবি তুলে জায়গা চিহ্নিত করুন',
    'Foto kerusakan dan tandai lokasinya',
  ],
  Location: ['جگہ', 'স্থান', 'Lokasi'],
  'Make the area safe': ['جگہ کو محفوظ کریں', 'জায়গাটি নিরাপদ করুন', 'Amankan area'],
  Done: ['ہو گیا', 'সম্পন্ন', 'Selesai'],
  'Sign placed': ['نشان لگا دیا', 'চিহ্ন বসানো হয়েছে', 'Tanda sudah dipasang'],
  'Supervisor told': [
    'سپروائزر کو بتا دیا',
    'সুপারভাইজারকে জানানো হয়েছে',
    'Supervisor sudah diberi tahu',
  ],
  // ── السلاسل ──
  'From receiving to delivery': [
    'وصولی سے ترسیل تک',
    'গ্রহণ থেকে ডেলিভারি পর্যন্ত',
    'Dari penerimaan sampai pengantaran',
  ],
  'Build → review → release': [
    'تیاری ← جائزہ ← جاری کرنا',
    'তৈরি → পর্যালোচনা → প্রকাশ',
    'Kerjakan → tinjau → rilis',
  ],
};

/**
 * يضيف ur/bn/id لكل نص {ar, en} داخل قالب أو سلسلة قبل حفظه (الموجود لا يُستبدل).
 * يعمل على أي عمق: الاسم، الخطوات، التعليمات، حقول النماذج وخياراتها.
 */
export function withWorkerLocales<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withWorkerLocales) as T;
  if (!value || typeof value !== 'object') return value;
  const o = value as Record<string, unknown>;
  if (typeof o.ar === 'string' && typeof o.en === 'string') {
    const trio = PACK_WORKER_TEXT[o.en];
    if (!trio) return value;
    return { ur: trio[0], bn: trio[1], id: trio[2], ...o } as T;
  }
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, withWorkerLocales(v)])) as T;
}
