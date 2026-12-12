// Use the learner's language for controls even when translating in reverse.
const TRANSLATOR_LABELS = {
  en: {
    signIn: 'Sign in', signInToTranslate: 'Sign in to translate',
    invite: 'Request an invite', email: 'Email', password: 'Password', or: 'or',
    emailCode: 'Email me a code', code: '6-digit code', verify: 'Sign in with code',
    inviteNote: 'Enter your email to request an invitation.',
    name: 'Name (optional)', more: 'More', today: 'Today',
    copy: 'Copy', copied: 'Copied', hear: 'Listen', save: 'Save', saved: 'Saved',
    clear: 'Clear text', change: 'Change languages', placeholder: 'Type a word or phrase',
    recent: 'Recent translations', translate: 'Translate', limit: 'Use 200 characters or fewer.'
  },
  fr: {
    signIn: 'Se connecter', signInToTranslate: 'Se connecter pour traduire',
    invite: 'Demander une invitation', email: 'Adresse e-mail', password: 'Mot de passe', or: 'ou',
    emailCode: 'Recevoir un code par e-mail', code: 'Code à 6 chiffres', verify: 'Se connecter avec le code',
    inviteNote: 'Saisissez votre adresse e-mail pour demander une invitation.',
    name: 'Nom (facultatif)', more: 'Plus', today: 'Aujourd’hui',
    copy: 'Copier', copied: 'Copié', hear: 'Écouter', save: 'Enregistrer', saved: 'Enregistré',
    clear: 'Effacer le texte', change: 'Modifier les langues', placeholder: 'Saisissez un mot ou une phrase',
    recent: 'Traductions récentes', translate: 'Traduire', limit: 'Limitez le texte à 200 caractères.'
  },
  es: {
    signIn: 'Iniciar sesión', signInToTranslate: 'Inicia sesión para traducir',
    invite: 'Solicitar una invitación', email: 'Correo electrónico', password: 'Contraseña', or: 'o',
    emailCode: 'Recibir un código por correo', code: 'Código de 6 dígitos', verify: 'Iniciar sesión con el código',
    inviteNote: 'Escribe tu correo electrónico para solicitar una invitación.',
    name: 'Nombre (opcional)', more: 'Más', today: 'Hoy',
    copy: 'Copiar', copied: 'Copiado', hear: 'Escuchar', save: 'Guardar', saved: 'Guardado',
    clear: 'Borrar texto', change: 'Cambiar idiomas', placeholder: 'Escribe una palabra o frase',
    recent: 'Traducciones recientes', translate: 'Traducir', limit: 'Usa 200 caracteres como máximo.'
  },
  pt: {
    signIn: 'Entrar', signInToTranslate: 'Entre para traduzir',
    invite: 'Pedir um convite', email: 'E-mail', password: 'Senha', or: 'ou',
    emailCode: 'Receber código por e-mail', code: 'Código de 6 dígitos', verify: 'Entrar com o código',
    inviteNote: 'Digite seu e-mail para pedir um convite.',
    name: 'Nome (opcional)', more: 'Mais', today: 'Hoje',
    copy: 'Copiar', copied: 'Copiado', hear: 'Ouvir', save: 'Salvar', saved: 'Salvo',
    clear: 'Limpar texto', change: 'Alterar idiomas', placeholder: 'Digite uma palavra ou frase',
    recent: 'Traduções recentes', translate: 'Traduzir', limit: 'Use no máximo 200 caracteres.'
  },
  el: {
    signIn: 'Σύνδεση', signInToTranslate: 'Συνδεθείτε για μετάφραση',
    invite: 'Ζητήστε πρόσκληση', email: 'Email', password: 'Κωδικός πρόσβασης', or: 'ή',
    emailCode: 'Λήψη κωδικού με email', code: 'Κωδικός 6 ψηφίων', verify: 'Σύνδεση με κωδικό',
    inviteNote: 'Εισαγάγετε το email σας για να ζητήσετε πρόσκληση.',
    name: 'Όνομα (προαιρετικό)', more: 'Περισσότερα', today: 'Σήμερα',
    copy: 'Αντιγραφή', copied: 'Αντιγράφηκε', hear: 'Ακρόαση', save: 'Αποθήκευση', saved: 'Αποθηκεύτηκε',
    clear: 'Εκκαθάριση κειμένου', change: 'Αλλαγή γλωσσών', placeholder: 'Γράψτε μια λέξη ή φράση',
    recent: 'Πρόσφατες μεταφράσεις', translate: 'Μετάφραση', limit: 'Χρησιμοποιήστε έως 200 χαρακτήρες.'
  },
  sq: {
    signIn: 'Hyr', signInToTranslate: 'Hyr për të përkthyer',
    invite: 'Kërko ftesë', email: 'Email', password: 'Fjalëkalimi', or: 'ose',
    emailCode: 'Më dërgo një kod me email', code: 'Kodi me 6 shifra', verify: 'Hyr me kod',
    inviteNote: 'Shkruaj adresën e emailit për të kërkuar një ftesë.',
    name: 'Emri (opsional)', more: 'Më shumë', today: 'Sot',
    copy: 'Kopjo', copied: 'U kopjua', hear: 'Dëgjo', save: 'Ruaj', saved: 'U ruajt',
    clear: 'Fshi tekstin', change: 'Ndrysho gjuhët', placeholder: 'Shkruaj një fjalë ose shprehje',
    recent: 'Përkthimet e fundit', translate: 'Përkthe', limit: 'Përdor deri në 200 karaktere.'
  },
  it: {
    signIn: 'Accedi', signInToTranslate: 'Accedi per tradurre',
    invite: 'Richiedi un invito', email: 'Email', password: 'Password', or: 'oppure',
    emailCode: 'Ricevi un codice via email', code: 'Codice a 6 cifre', verify: 'Accedi con il codice',
    inviteNote: 'Inserisci la tua email per richiedere un invito.',
    name: 'Nome (facoltativo)', more: 'Altro', today: 'Oggi',
    copy: 'Copia', copied: 'Copiato', hear: 'Ascolta', save: 'Salva', saved: 'Salvato',
    clear: 'Cancella testo', change: 'Cambia lingue', placeholder: 'Scrivi una parola o una frase',
    recent: 'Traduzioni recenti', translate: 'Traduci', limit: 'Usa al massimo 200 caratteri.'
  },
  ja: {
    signIn: 'ログイン', signInToTranslate: 'ログインして翻訳',
    invite: '招待を申請', email: 'メールアドレス', password: 'パスワード', or: 'または',
    emailCode: 'メールでコードを受け取る', code: '6桁のコード', verify: 'コードでログイン',
    inviteNote: '招待を申請するには、メールアドレスを入力してください。',
    name: '名前（任意）', more: 'その他', today: '今日',
    copy: 'コピー', copied: 'コピー済み', hear: '聞く', save: '保存', saved: '保存済み',
    clear: '入力を消去', change: '言語を変更', placeholder: '単語やフレーズを入力',
    recent: '最近の翻訳', translate: '翻訳', limit: '200文字以内で入力してください。'
  },
  de: {
    signIn: 'Anmelden', signInToTranslate: 'Zum Übersetzen anmelden',
    invite: 'Einladung anfordern', email: 'E-Mail-Adresse', password: 'Passwort', or: 'oder',
    emailCode: 'Code per E-Mail erhalten', code: '6-stelliger Code', verify: 'Mit Code anmelden',
    inviteNote: 'Gib deine E-Mail-Adresse ein, um eine Einladung anzufordern.',
    name: 'Name (optional)', more: 'Mehr', today: 'Heute',
    copy: 'Kopieren', copied: 'Kopiert', hear: 'Anhören', save: 'Speichern', saved: 'Gespeichert',
    clear: 'Text löschen', change: 'Sprachen ändern', placeholder: 'Wort oder Satz eingeben',
    recent: 'Letzte Übersetzungen', translate: 'Übersetzen', limit: 'Gib höchstens 200 Zeichen ein.'
  },
  ko: {
    signIn: '로그인', signInToTranslate: '로그인하고 번역하기',
    invite: '초대 요청', email: '이메일', password: '비밀번호', or: '또는',
    emailCode: '이메일로 코드 받기', code: '6자리 코드', verify: '코드로 로그인',
    inviteNote: '초대를 요청하려면 이메일 주소를 입력하세요.',
    name: '이름(선택 사항)', more: '더 보기', today: '오늘',
    copy: '복사', copied: '복사됨', hear: '듣기', save: '저장', saved: '저장됨',
    clear: '입력 지우기', change: '언어 변경', placeholder: '단어나 문구를 입력하세요',
    recent: '최근 번역', translate: '번역', limit: '200자 이내로 입력하세요.'
  },
  nl: {
    signIn: 'Inloggen', signInToTranslate: 'Log in om te vertalen',
    invite: 'Uitnodiging aanvragen', email: 'E-mailadres', password: 'Wachtwoord', or: 'of',
    emailCode: 'Code per e-mail ontvangen', code: '6-cijferige code', verify: 'Inloggen met code',
    inviteNote: 'Vul je e-mailadres in om een uitnodiging aan te vragen.',
    name: 'Naam (optioneel)', more: 'Meer', today: 'Vandaag',
    copy: 'Kopiëren', copied: 'Gekopieerd', hear: 'Beluisteren', save: 'Opslaan', saved: 'Opgeslagen',
    clear: 'Tekst wissen', change: 'Talen wijzigen', placeholder: 'Typ een woord of zin',
    recent: 'Recente vertalingen', translate: 'Vertalen', limit: 'Gebruik maximaal 200 tekens.'
  },
  ru: {
    signIn: 'Войти', signInToTranslate: 'Войдите, чтобы перевести текст',
    invite: 'Запросить приглашение', email: 'Электронная почта', password: 'Пароль', or: 'или',
    emailCode: 'Получить код на почту', code: 'Код из 6 цифр', verify: 'Войти по коду',
    inviteNote: 'Введите адрес электронной почты, чтобы запросить приглашение.',
    name: 'Имя (необязательно)', more: 'Ещё', today: 'Сегодня',
    copy: 'Копировать', copied: 'Скопировано', hear: 'Слушать', save: 'Сохранить', saved: 'Сохранено',
    clear: 'Очистить текст', change: 'Изменить языки', placeholder: 'Введите слово или фразу',
    recent: 'Недавние переводы', translate: 'Перевести', limit: 'Введите не более 200 символов.'
  },
  zh: {
    signIn: '登录', signInToTranslate: '登录后翻译',
    invite: '申请邀请', email: '电子邮箱', password: '密码', or: '或',
    emailCode: '通过邮件接收验证码', code: '6位验证码', verify: '使用验证码登录',
    inviteNote: '请输入邮箱地址以申请邀请。',
    name: '姓名（选填）', more: '更多', today: '今天',
    copy: '复制', copied: '已复制', hear: '朗读', save: '保存', saved: '已保存',
    clear: '清空文本', change: '更改语言', placeholder: '输入单词或短语',
    recent: '最近的翻译', translate: '翻译', limit: '请输入不超过200个字符。'
  },
  ar: {
    signIn: 'تسجيل الدخول', signInToTranslate: 'سجّل الدخول للترجمة',
    invite: 'طلب دعوة', email: 'البريد الإلكتروني', password: 'كلمة المرور', or: 'أو',
    emailCode: 'أرسل لي رمزًا عبر البريد الإلكتروني', code: 'رمز من 6 أرقام', verify: 'الدخول بالرمز',
    inviteNote: 'أدخل بريدك الإلكتروني لطلب دعوة.',
    name: 'الاسم (اختياري)', more: 'المزيد', today: 'اليوم',
    copy: 'نسخ', copied: 'تم النسخ', hear: 'استماع', save: 'حفظ', saved: 'تم الحفظ',
    clear: 'مسح النص', change: 'تغيير اللغات', placeholder: 'اكتب كلمة أو عبارة',
    recent: 'الترجمات الأخيرة', translate: 'ترجمة', limit: 'استخدم 200 حرف كحد أقصى.'
  },
  hi: {
    signIn: 'साइन इन करें', signInToTranslate: 'अनुवाद के लिए साइन इन करें',
    invite: 'आमंत्रण माँगें', email: 'ईमेल', password: 'पासवर्ड', or: 'या',
    emailCode: 'ईमेल पर कोड भेजें', code: '6 अंकों का कोड', verify: 'कोड से साइन इन करें',
    inviteNote: 'आमंत्रण माँगने के लिए अपना ईमेल दर्ज करें।',
    name: 'नाम (वैकल्पिक)', more: 'और', today: 'आज',
    copy: 'कॉपी करें', copied: 'कॉपी हो गया', hear: 'सुनें', save: 'सहेजें', saved: 'सहेजा गया',
    clear: 'टेक्स्ट हटाएँ', change: 'भाषाएँ बदलें', placeholder: 'कोई शब्द या वाक्यांश लिखें',
    recent: 'हाल के अनुवाद', translate: 'अनुवाद करें', limit: 'अधिकतम 200 अक्षर लिखें।'
  },
  tr: {
    signIn: 'Giriş yap', signInToTranslate: 'Çeviri için giriş yap',
    invite: 'Davetiye iste', email: 'E-posta', password: 'Şifre', or: 'veya',
    emailCode: 'E-postama kod gönder', code: '6 haneli kod', verify: 'Kodla giriş yap',
    inviteNote: 'Davetiye istemek için e-posta adresini gir.',
    name: 'Ad (isteğe bağlı)', more: 'Daha fazla', today: 'Bugün',
    copy: 'Kopyala', copied: 'Kopyalandı', hear: 'Dinle', save: 'Kaydet', saved: 'Kaydedildi',
    clear: 'Metni temizle', change: 'Dilleri değiştir', placeholder: 'Bir kelime veya ifade yaz',
    recent: 'Son çeviriler', translate: 'Çevir', limit: 'En fazla 200 karakter kullan.'
  },
  pl: {
    signIn: 'Zaloguj się', signInToTranslate: 'Zaloguj się, aby tłumaczyć',
    invite: 'Poproś o zaproszenie', email: 'Adres e-mail', password: 'Hasło', or: 'lub',
    emailCode: 'Wyślij mi kod e-mailem', code: 'Kod 6-cyfrowy', verify: 'Zaloguj się kodem',
    inviteNote: 'Podaj adres e-mail, aby poprosić o zaproszenie.',
    name: 'Imię (opcjonalnie)', more: 'Więcej', today: 'Dzisiaj',
    copy: 'Kopiuj', copied: 'Skopiowano', hear: 'Odsłuchaj', save: 'Zapisz', saved: 'Zapisano',
    clear: 'Wyczyść tekst', change: 'Zmień języki', placeholder: 'Wpisz słowo lub wyrażenie',
    recent: 'Ostatnie tłumaczenia', translate: 'Przetłumacz', limit: 'Wpisz maksymalnie 200 znaków.'
  },
  th: {
    signIn: 'เข้าสู่ระบบ', signInToTranslate: 'เข้าสู่ระบบเพื่อแปล',
    invite: 'ขอคำเชิญ', email: 'อีเมล', password: 'รหัสผ่าน', or: 'หรือ',
    emailCode: 'รับรหัสทางอีเมล', code: 'รหัส 6 หลัก', verify: 'เข้าสู่ระบบด้วยรหัส',
    inviteNote: 'กรอกอีเมลเพื่อขอคำเชิญ',
    name: 'ชื่อ (ไม่บังคับ)', more: 'เพิ่มเติม', today: 'วันนี้',
    copy: 'คัดลอก', copied: 'คัดลอกแล้ว', hear: 'ฟัง', save: 'บันทึก', saved: 'บันทึกแล้ว',
    clear: 'ล้างข้อความ', change: 'เปลี่ยนภาษา', placeholder: 'พิมพ์คำหรือวลี',
    recent: 'คำแปลล่าสุด', translate: 'แปล', limit: 'พิมพ์ได้ไม่เกิน 200 ตัวอักษร'
  },
  sw: {
    signIn: 'Ingia', signInToTranslate: 'Ingia ili kutafsiri',
    invite: 'Omba mwaliko', email: 'Barua pepe', password: 'Nenosiri', or: 'au',
    emailCode: 'Nitumie msimbo kwa barua pepe', code: 'Msimbo wa tarakimu 6', verify: 'Ingia kwa msimbo',
    inviteNote: 'Weka anwani yako ya barua pepe ili kuomba mwaliko.',
    name: 'Jina (si lazima)', more: 'Zaidi', today: 'Leo',
    copy: 'Nakili', copied: 'Imenakiliwa', hear: 'Sikiliza', save: 'Hifadhi', saved: 'Imehifadhiwa',
    clear: 'Futa maandishi', change: 'Badilisha lugha', placeholder: 'Andika neno au kifungu cha maneno',
    recent: 'Tafsiri za hivi karibuni', translate: 'Tafsiri', limit: 'Tumia hadi herufi 200.'
  },
  vi: {
    signIn: 'Đăng nhập', signInToTranslate: 'Đăng nhập để dịch',
    invite: 'Yêu cầu lời mời', email: 'Email', password: 'Mật khẩu', or: 'hoặc',
    emailCode: 'Nhận mã qua email', code: 'Mã gồm 6 chữ số', verify: 'Đăng nhập bằng mã',
    inviteNote: 'Nhập địa chỉ email để yêu cầu lời mời.',
    name: 'Tên (không bắt buộc)', more: 'Thêm', today: 'Hôm nay',
    copy: 'Sao chép', copied: 'Đã sao chép', hear: 'Nghe', save: 'Lưu', saved: 'Đã lưu',
    clear: 'Xóa văn bản', change: 'Đổi ngôn ngữ', placeholder: 'Nhập một từ hoặc cụm từ',
    recent: 'Bản dịch gần đây', translate: 'Dịch', limit: 'Nhập tối đa 200 ký tự.'
  },
  id: {
    signIn: 'Masuk', signInToTranslate: 'Masuk untuk menerjemahkan',
    invite: 'Minta undangan', email: 'Email', password: 'Kata sandi', or: 'atau',
    emailCode: 'Kirim kode ke email saya', code: 'Kode 6 digit', verify: 'Masuk dengan kode',
    inviteNote: 'Masukkan alamat email untuk meminta undangan.',
    name: 'Nama (opsional)', more: 'Lainnya', today: 'Hari ini',
    copy: 'Salin', copied: 'Disalin', hear: 'Dengarkan', save: 'Simpan', saved: 'Tersimpan',
    clear: 'Hapus teks', change: 'Ubah bahasa', placeholder: 'Ketik kata atau frasa',
    recent: 'Terjemahan terbaru', translate: 'Terjemahkan', limit: 'Gunakan maksimal 200 karakter.'
  }
};
