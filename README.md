# Rotian · Bağlantılar

Film, dizi, müzik ve oyun profillerimin tek yerde toplandığı sade, statik bir bağlantı sayfası. Framework ya da build adımı yok, düz HTML, CSS ve JavaScript.

## Dosyalar

```
.
├── index.html        # sayfa ve bağlantılar
├── style.css         # tüm stiller (renkler en üstteki :root içinde)
├── script.js         # hover ve tıklama sesleri
├── assets/
│   └── avatar.jpg    # profil fotoğrafı (aynı zamanda favicon)
└── README.md
```

## Yerelde görmek

Dosyayı doğrudan tarayıcıda açabilirsin (`index.html`). Ya da küçük bir sunucuyla:

```bash
python3 -m http.server 8000
# sonra http://localhost:8000
```

## GitHub'a yüklemek

```bash
git init
git add .
git commit -m "İlk sürüm"
git branch -M main
git remote add origin https://github.com/KULLANICI_ADIN/REPO_ADI.git
git push -u origin main
```

## Cloudflare Pages'e yayınlamak

1. Cloudflare panelinde **Workers & Pages** bölümüne git.
2. **Create application** → **Pages** sekmesi → **Import an existing Git repository**.
3. GitHub hesabını bağla ve bu repoyu seç.
4. Ayarlar:

   | Ayar | Değer |
   |---|---|
   | Production branch | `main` |
   | Build command | `exit 0` (ya da boş bırak) |
   | Build output directory | `/` (repo kökü) |

5. **Save and Deploy**. Birkaç saniye sonra sayfan `proje-adi.pages.dev` adresinde yayında olur. Sonrasında `main` dalına her `git push` otomatik olarak yeniden yayınlanır.

Kendi alan adını bağlamak için projenin **Custom domains** sekmesini kullanabilirsin.

## Düzenlemek

- **Linkler ve yazılar:** `index.html` içindeki `<li>` blokları (sıralama da buradan değişir).
- **Renkler:** `style.css` en üstündeki `:root` değişkenleri.
- **Fotoğraf:** `assets/avatar.jpg` dosyasını aynı isimle değiştir.
- **Sesler:** `script.js` içindeki `wind` (hover) ve `click` (tıklama) fonksiyonları. Sesleri tamamen kaldırmak için `index.html` içindeki `<script src="script.js" defer></script>` satırını sil.

## Notlar

- Sesler ses dosyası olmadan tarayıcıda üretilir. Tarayıcılar sayfada ilk tıklamaya kadar sesi kapalı tuttuğu için hover sesi ilk tıklamadan sonra başlar.
- Logolar Simple Icons projesinden (Steam, Discord, Spotify) ya da elle çizilmiş sadeleştirilmiş SVG'lerdir. Marka logoları ilgili şirketlerin ticari markalarıdır.
