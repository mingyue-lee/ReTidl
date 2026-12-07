// Help: questions and answers about every part of ReTidl, with a search box. Home → Yardım, or Settings → Yardım.
// The texts live here (Turkish and English side by side) instead of in i18n.js, because they are long.
// When a feature changes, change its answer here too.
import { $, $$, esc } from './util.js';
import { icon } from './icons.js';
import { modal } from './ui.js';
import { t, LANG } from './i18n.js';

const TR = [
  ['Başlarken', [
    ['ReTidl nedir?', 'Arkadaşlarınla yazışabildiğin, sesli ve görüntülü arayabildiğin, sunucular kurabildiğin bir sohbet uygulaması. Reklam yok ve ücretsiz (isteğe bağlı Tide paketleri ekstralar ekler). Tarayıcıda, Windows uygulamasında ve Android uygulamasında çalışır.'],
    ['Ekranın solundaki simgeler ne işe yarıyor?', 'En üstteki ReTidl simgesi ana sayfan: arkadaşların ve direkt mesajların. Altındaki oynat simgesi Klipler. Onun altında katıldığın sunucular sıralanır. "+" yeni sunucu kurar ya da bir sunucuya katılır, pusula simgesi davetle katılmak içindir.'],
    ['Birini ya da bir sohbeti nasıl hızlıca bulurum?', 'Ana sayfada en üstteki "Sohbet bul ya da başlat" kutusuna tıkla ve yazmaya başla. Arkadaşların, grupların ve sunucu kanalların arasında arar.'],
    ['Dili nasıl değiştiririm?', 'Sol alttaki dişli simgesiyle Ayarlar\'ı aç, "Dil" bölümüne gir. Türkçe ve İngilizce var.'],
    ['Telefonda nasıl kullanırım?', `Android için uygulama var: İndir sayfasından APK'yı indir. iPhone'da ${location.host}'u Safari'de aç, Paylaş'a dokun, "Ana Ekrana Ekle"yi seç. Telefonda ekranı sağa kaydırarak listeye, sola kaydırarak sohbete geçebilirsin.`],
  ]],
  ['Arkadaşlar', [
    ['Nasıl arkadaş eklerim?', 'Ana sayfa → Arkadaşlar → "Arkadaş Ekle". Kişinin kullanıcı adını yaz ve isteği gönder. Kabul ettiğinde arkadaş olursunuz.'],
    ['Gelen arkadaşlık isteklerini nerede görürüm?', 'Arkadaşlar → "Bekleyen" sekmesinde. Yeşil tik kabul eder, çarpı reddeder. Bekleyen istek sayısı ReTidl simgesinin üzerinde kırmızı rozet olarak görünür.'],
    ['Bir arkadaşı nasıl çıkarırım ya da engellerim?', 'Kişinin adına sağ tıkla (telefonda basılı tut) ve "Arkadaşı Çıkar" ya da "Engelle"yi seç. Engellediğin kişi sana yazamaz ve seni arayamaz. Engellediklerin Arkadaşlar → "Engellenen" sekmesinde durur.'],
    ['Ortak arkadaşları ve ortak sunucuları nasıl görürüm?', 'Birinin profilini aç ve "Tüm Profili Görüntüle"ye bas. "Ortak Sunucular" ve "Ortak Arkadaşlar" sekmeleri orada.'],
  ]],
  ['Direkt mesajlar ve gruplar', [
    ['Birine nasıl mesaj atarım?', 'Arkadaş listesinde kişinin yanındaki mesaj simgesine tıkla ya da profilinden "Mesaj"a bas. Sohbet, ana sayfadaki "Direkt Mesajlar" listesine eklenir.'],
    ['Grup DM nasıl açarım?', 'Ana sayfada "Direkt Mesajlar" başlığının yanındaki "+" işaretine tıkla, arkadaşlarını seç ve oluştur. Bir grupta en fazla 15 kişi olabilir. Zaten açık bir DM\'ye birini eklemek için sohbetin üstündeki "DM\'ye Arkadaş Ekle" simgesini kullan.'],
    ['Grubun adını nasıl değiştiririm?', 'Grup sohbetinin üstündeki ada tıkla ve yeni adı yaz.'],
    ['Bir sohbeti listeden nasıl kaldırırım?', 'Listede sohbetin üzerine gel ve çarpıya bas. Mesajlar silinmez; o kişi yazınca sohbet geri gelir. Gruptan tamamen çıkmak için gruba sağ tıklayıp "Gruptan Ayrıl"ı seç.'],
    ['"Görüldü" ne demek?', 'Direkt mesajlarda, son mesajını karşı taraf gördüğünde altında "Görüldü" yazar. Gruplarda görenlerin adları gösterilir.'],
    ["Mesajlarım uçtan uca şifreli mi?", "Evet, DM ve grup sohbetlerinde. Mesaj senin cihazında kilitlenir ve sadece sohbetteki kişilerin cihazında açılır; ReTidl sunucusu sadece okunamayan bir karmaşa saklar. Sohbetin üstündeki kilit mor olunca sohbet şifrelidir. Sunucu kanalları şifreli değildir, DM'lerdeki resim ve dosyalar da henüz değil."],
    ["Şifrelemeyi nasıl açarım? Sohbet PIN'i nedir?", "Ayarlar → Gizlilik → Uçtan uca şifreleme, ya da bir DM'deki \"Aç\" düğmesi. En az 6 karakterlik bir sohbet PIN'i seçersin. Anahtarın bu PIN ile kilitlenip saklanır; yeni bir cihazda giriş yapınca PIN'i yazarak eski mesajlarını açarsın. PIN cihazından hiç çıkmaz."],
    ["Sohbet PIN'imi unutursam ne olur?", "Kimse onu senin için açamaz, biz de. \"PIN'imi unuttum\" ile yeni bir anahtar yaparsın: yeni mesajlar şifreli devam eder, ama eski şifreli mesajlar artık açılamaz."],
    ["Şifreli bir mesajı şikâyet edebilir miyim?", "Evet. Şikâyet ettiğin mesajlar için uygulaman sadece o mesajların anahtarını gönderir; moderasyon ekibi sadece onları okuyabilir, sohbetin geri kalanını değil."],
    ["Başka dilde yazılan bir mesajı nasıl çeviririm?", "Mesajın üzerine gel ve çeviri simgesine bas (telefonda mesaja uzun bas → \"Çevir\"). Mesaj senin dilinde gösterilir; \"Aslını göster\" ile ilk hâline dönersin. Senin dilinde olmayan mesajlar her yerde (DM'ler, gruplar ve sunucu kanalları) kendiliğinden çevrilir; sohbetin üstündeki çeviri simgesi o sohbette otomatik çeviriyi kapatır. Sunucu kanalları ve şifresiz mesajlar ReTidl üzerinden DeepL ile çevrilir; şifreli mesajlar hiçbir yere gönderilmez, sadece cihazında (bilgisayardaki yeni Chrome ve Edge) çevrilir."],
  ]],
  ['Mesaj yazma', [
    ['Birini nasıl etiketlerim?', 'Mesaj kutusuna @ yaz; etiketleyebileceğin kişiler listelenir. Yazmaya devam edince liste daralır. Ok tuşlarıyla seç, Enter ya da Tab ile ekle. Etiketlenen kişi bildirim alır.'],
    ['Bir kanalı nasıl gösteririm?', 'Sunucuda mesaj kutusuna # yaz ve kanalı seç. Gönderilen mesajda kanal adı tıklanabilir olur ve o kanala götürür.'],
    ['Emojileri nasıl kullanırım?', 'İki yolu var. Mesaj kutusundaki gülen yüz simgesi emoji seçiciyi açar. Ya da iki nokta ile yaz: ":gul" yazınca öneriler çıkar, ":smile:" gibi tam bir kod yazınca emojiye dönüşür. Bu, yorumlarda, sunucu ve kanal adlarında, duyurularda, yani uygulamadaki her yazı kutusunda çalışır.'],
    ['GIF nasıl gönderirim?', 'Mesaj kutusundaki GIF düğmesine bas, ara ve birini seç.'],
    ['Resim nasıl gönderirim?', 'Mesaj kutusunun solundaki "+" düğmesiyle seç, resmi kutuya sürükle ya da kopyaladığın resmi yapıştır. Bir mesajda en fazla 4 resim olabilir.'],
    ['Anket nasıl yaparım?', 'Mesaj kutusundaki anket simgesine bas. Soruyu ve 2-10 cevabı yaz, tek ya da çoklu seçim ve süreyi (1 saat ile 1 hafta arası) belirle.'],
    ['Bir mesajı nasıl yanıtlarım, düzenlerim ya da silerim?', 'Mesajın üzerine gel (telefonda basılı tut): yanıtla, tepki ekle, düzenle ve sil düğmeleri çıkar. Boş mesaj kutusunda yukarı ok tuşu son mesajını düzenlemeye açar. Yalnızca kendi mesajlarını düzenleyebilirsin.'],
    ['Mesaja nasıl tepki eklerim?', 'Mesajın üzerine gelip "Tepki Ekle"ye bas ve bir emoji seç. Var olan bir tepkiye tıklayarak sen de katılabilirsin.'],
    ['Yazıyı nasıl kalın ya da eğik yaparım?', '**kalın**, *eğik*, __altı çizili__, ~~üstü çizili~~, `kod` ve ||spoiler|| yazabilirsin. Satır başına > koyarsan alıntı olur. Yeni satır için Shift+Enter.'],
    ['Karşı taraf yazdığımı görüyor mu?', 'Mesaj kutusunda en az bir karakter varken "yazıyor…" görünür. Kutuyu boşaltınca kaybolur.'],
  ]],
  ['Aramalar', [
    ['Sesli ya da görüntülü arama nasıl başlatırım?', 'Bir DM ya da grup sohbetinin üstündeki telefon simgesi sesli, kamera simgesi görüntülü arama başlatır. Karşı tarafın uygulaması çalar; Android uygulamasında telefon kapalıyken bile gerçek arama gibi çalar.'],
    ['Sunucuda sesli sohbete nasıl katılırım?', 'Sunucudaki bir ses kanalına tıklaman yeterli. Çıkmak için sol alttaki "Bağlantıyı Kes" düğmesine bas.'],
    ['Ekranımı nasıl paylaşırım?', 'Aramadayken "Ekranını Paylaş" düğmesine bas ve bir ekran ya da pencere seç. Windows uygulamasında ekranın sesi de paylaşılır.'],
    ['Mikrofonumu nasıl kapatırım?', 'Sol alttaki mikrofon simgesi seni susturur, kulaklık simgesi hem mikrofonu hem sesi kapatır. Windows uygulamasında bunlara tuş atayabilirsin: Ayarlar → Tuş Atamaları.'],
    ['Aramalar kaydediliyor mu? IP adresim görünüyor mu?', 'Hayır. Aramalar kaydedilmez ve saklanmaz. Ses ve görüntü şifreli olarak bir aktarıcı üzerinden gider, bu yüzden aramadaki kişiler birbirinin IP adresini göremez.'],
    ['Ses ya da mikrofon çalışmıyor, ne yapmalıyım?', 'Ayarlar → Ses ve Görüntü\'den doğru mikrofonu ve hoparlörü seç. Tarayıcıda adres çubuğundaki kilit simgesinden mikrofon iznini kontrol et. Sorun sürerse sayfayı yenile.'],
  ]],
  ['Sunucular', [
    ['Sunucu nasıl kurarım?', 'Soldaki "+" simgesine bas, "Kendim Oluşturayım"ı seç, bir ad ve istersen bir resim ver. Sunucu bir metin ve bir ses kanalıyla açılır.'],
    ['Bir sunucuya nasıl katılırım?', 'Sana gönderilen davet bağlantısına tıkla ya da "+" → "Bir Sunucuya Katıl"a bağlantıyı yapıştır. "QR Kod Okut" ile kamerayla da katılabilirsin.'],
    ['İnsanları sunucuma nasıl davet ederim?', 'Sunucunun adına tıkla → "İnsanları Davet Et". Bağlantıyı kopyalayabilir, arkadaşlarına tek tıkla gönderebilir ya da QR kodunu gösterebilirsin. Davet bağlantılarının süresi dolmaz.'],
    ['Discord sunucumu ReTidl\'a taşıyabilir miyim?', 'Evet. "+" → "Sunucuyu Discord\'dan taşı". Roller, kategoriler, kanallar ve izinler kopyalanır; mesajlar kopyalanmaz. İstersen Discord\'daki kanallara "ReTidl\'a taşındık" mesajı bırakılır ve yazışma kilitlenir.'],
    ['Kanal ve kategori nasıl oluştururum?', 'Sunucunun adına tıkla → "Kanal Oluştur" ya da "Kategori Oluştur". Metin, ses ve soru-cevap kanalı açabilirsin. Kanalları sürükleyerek sıralayabilirsin.'],
    ['Ders odası (Pomodoro) nedir?', 'Bir ses kanalını oluştururken ya da düzenlerken "Ders Modu"nu açarsan, kanaldaki herkesin birlikte gördüğü bir Pomodoro sayacı olur: çalışma ve mola süreleri sırayla sayar.'],
    ['Soru-cevap kanalı nedir?', 'Soruların başlık olarak açıldığı, cevapların oylandığı kanal türü. En çok oy alan cevap üste çıkar ve soruyu soran, işine yarayan cevabı kabul edilmiş olarak işaretleyebilir.'],
    ['Sunucudan nasıl ayrılırım?', 'Sunucunun adına tıkla → "Sunucudan Ayrıl". Sunucunun sahibiysen ayrılamazsın, sunucuyu silmen gerekir.'],
  ]],
  ['Sunucu yönetimi', [
    ['Rol nasıl oluşturur ve veririm?', 'Sunucu adı → Sunucu Ayarları → Roller → "Rol Oluştur". Ad, renk ve izinleri seç. Rolü vermek için Üyeler sayfasında kişinin yanındaki "+" işaretine bas. Listede üstte olan roller alttakileri yönetebilir.'],
    ['Bir kanalı sadece bazı rollere nasıl açarım?', 'Kanala sağ tıkla → "Kanalı Düzenle" → izinler. Her rol için görme, yazma, resim gönderme ve sese bağlanma ayrı ayrı açılıp kapatılabilir. Böylece yalnızca okunabilen duyuru kanalı ya da gizli oda yapabilirsin.'],
    ['Birini nasıl atarım, yasaklarım ya da sustururum?', 'Kişiye sağ tıkla ya da Sunucu Ayarları → Üyeler\'de yanındaki üç noktaya bas. "Zaman aşımı" bir süreliğine yazmasını engeller, "At" sunucudan çıkarır (tekrar katılabilir), "Yasakla" geri gelmesini engeller.'],
    ['Beyaz liste nedir?', 'Sunucu Ayarları → Beyaz Liste. Açınca davet bağlantısıyla yalnızca listeye yazdığın kullanıcı adları katılabilir. İstersen listede olmayanların "beni ekle" diye mesaj bırakmasına izin verebilirsin; mesajlar aynı sayfada görünür.'],
    ['Yasak itirazı nedir?', 'Sunucudan yasaklanan biri davet bağlantısını denediğinde bir itiraz yazabilir. İtirazlar Sunucu Ayarları → Yasaklar\'da görünür: "Kabul Et ve Yasağı Kaldır" ya da "Reddet". Bu özelliği aynı sayfadan kapatabilirsin.'],
    ["Sunucu karşılaması (onboarding) nedir?", "Sunucu Ayarları → Onboarding. Yeni gelenlere önce kuralları kabul ettirir, sonra soruları tek tek sorar; seçtikleri cevaplar onlara rol verir. \"Zorunlu\" işaretli adımlar bitmeden yazamaz ve sese giremezler. Kuralları ya da zorunlu soruları değiştirirsen herkes karşılamayı yeniden yapar."],
    ['Sunucumu nasıl silerim?', 'Sunucu Ayarları\'nın en altındaki "Sunucuyu Sil". Kanallar ve mesajlar herkes için silinir ve geri alınamaz.'],
  ]],
  ['Profil', [
    ['Profil resmimi, afişimi ve adımı nasıl değiştiririm?', 'Ayarlar → Profiller. Görünen ad, zamirler, profil etiketi, hakkımda yazısı, profil resmi ve afiş burada. Afiş ve resim için GIF de kullanabilirsin. Değişiklikleri görmek için "Kaydet"e bas.'],
    ['Özel durum nasıl yazarım?', 'Sol alttaki kendi adına tıkla → "Özel Durum Ayarla". Bir emoji ve kısa bir yazı ekleyebilirsin. Aynı yerden çevrimiçi, boşta, rahatsız etmeyin ya da görünmez olabilirsin.'],
    ['Sevdiğim oyunları profilime nasıl eklerim?', 'Ayarlar → Profiller → "Sevdiğim Oyunlar" → "+". Oyunu ara ve seç; kapağı kendiliğinden gelir. En fazla 20 oyun ekleyebilirsin.'],
    ['Sevdiğim film ve dizileri nasıl eklerim?', 'Ayarlar → Profiller → "Sevdiğim Filmler ve Diziler" → "+". Adını ara ya da haftanın popülerlerinden seç. En fazla 20 tane ekleyebilirsin.'],
    ['"Oynuyor" yazısı nasıl çıkıyor?', 'Windows uygulaması, bildiği bir oyunu açtığında bunu fark eder ve profilinde "Oynuyor" kartını süresiyle gösterir. Ayarlar → Oyun Etkinliği\'nden kapatabilir ya da tanımadığı bir oyunu öğretebilirsin. Yalnızca oyunun adı paylaşılır.'],
    ['Profil beğenileri nedir?', 'Arkadaşların profilini beğenebilir ya da beğenmeyebilir. Sayıyı gizlemek için Ayarlar → Profiller\'de "Beğenileri gizle"yi aç.'],
    ['Rozetler ne anlama geliyor?', 'Rozetin üzerine gelince adını görürsün. Örneğin Erken Destekçi rozeti ReTidl\'a ilk katılan 50 kişiye verilir; bazıları da ödüllerden ya da elçilikten gelir.'],
  ]],
  ['Klipler', [
    ['Klipler nedir, nerede?', 'Kısa, dikey videoların akışı. Soldaki ReTidl simgesinin hemen altındaki oynat simgesine bas. Aşağı kaydırarak, ok tuşlarıyla ya da sağdaki oklarla sonraki klibe geçersin.'],
    ['Klip nasıl paylaşırım?', 'Klipler → "Klip Paylaş". En fazla 60 saniye ve 60 MB. Yeni hesaplar ilk 12 saatten sonra paylaşabilir. Her klip bir moderatör onaylayana kadar yalnızca sana görünür.'],
    ['Klibim neden "İncelemede"?', 'Yeni paylaşanların klipleri önce bir moderatör tarafından izlenir. Onaylanınca akışta ve profilinde görünür. Reddedilirse nedenini "Kliplerim" sekmesinde görürsün.'],
    ['Beğenme, yorum ve yeniden paylaşma nasıl çalışır?', 'Klibin sağındaki sütun: kalp beğenir (sayıya tıklarsan beğenenleri görürsün), konuşma balonu yorumları açar, iki oklu simge yeniden paylaşır (istersen bir yazı ekleyerek), ok simgesi klibi arkadaşlarına ya da gruplarına gönderir.'],
    ['Yorumlarda neler yapabilirim?', 'Yorumu beğenebilir, "Yanıtla" ile cevap yazabilir, "Bildir" ile bildirebilirsin. Kendi klibindeki bir yorumu "Sabitle" ile en üste alabilirsin. Kendi yorumunu, klibin sahibiysen de her yorumu silebilirsin.'],
    ['Telefonda bir mesaja hızlıca nasıl yanıt veririm?', 'Mesajı sağa kaydır ve bırak: yanıt kutusu o mesaj için açılır.'],
    ['Bir hikayeyi beğenebilir ya da GIF ile yanıtlayabilir miyim?', 'Evet. Bir arkadaşının hikayesini izlerken beğenmek için kalbe, GIF ile yanıtlamak için yanıt kutusundaki "GIF"e bas. Hikayesini kimin beğendiğini yalnızca sahibi, "gördü" listesinde görür.'],
    ['Profil resmim GIF olabilir mi?', 'Evet. Profil resmi olarak en fazla 2 MB\'lık bir GIF seç; hareketli kalır.'],
    ['Çıkartma nasıl yapar ve gönderirim?', 'Herhangi bir sohbette GIF\'in yanındaki çıkartma düğmesine bas. "Çıkartmalarım" altında "+"ya basıp bir resim seç: senin çıkartman olur (en fazla 30) ve her sohbette kullanabilirsin. Üyesi olduğun sunucuların çıkartmaları seninkilerin altında listelenir. Göndermek için çıkartmaya tıkla. Sunucu çıkartmaları Sunucu Ayarları → Çıkartmalar bölümünden eklenir.'],
    ['Biyografimde birini nasıl etiketlerim?', 'Ayarlar → Profil → Hakkımda: @ ve kullanıcı adını yaz (öneriler önce arkadaşlarını gösterir). Profilini açan herkes adı görür ve tıklayıp o profili açabilir. Etiketlediğin arkadaşa DM üzerinden bir bildirim gider.'],
    ['Sunucuma nasıl özel emoji eklerim?', 'Sunucu Ayarları → Emoji → "Emoji Yükle" ("Sunucuyu Yönet" iznin olmalı). Sunucu başına en fazla 50. Kutusuna yazarak adını değiştirebilirsin. Üyeler :ad: yazarak ya da emoji düğmesinden kullanır; orada sunucunun en üstte kendi bölümü olur.'],
    ['Bir sunucuyu nasıl kopyalarım?', 'Kanalların üstündeki sunucu adına tıkla (ya da sunucu simgesine sağ tıkla) → "Sunucuyu Kopyala". Aynı kategorilere, kanallara, rollere ve kanal izinlerine sahip, sahibi olduğun yeni bir sunucu oluşur. Üyeler, mesajlar, yasaklar ve davetler kopyalanmaz. Asıl sunucuda "Sunucuyu Yönet" iznin olmalı.'],
    ['Kullanıcı adımı nasıl değiştiririm?', 'Ayarlar → Hesabım → Kullanıcı Adı yanındaki "Düzenle". Yenisini ve şifreni yaz. Bunu 14 günde bir yapabilirsin; eski kullanıcı adın o 14 gün boyunca senin için saklanır.'],
    ['Katılacak sunucuları nasıl bulurum?', 'Soldaki sunucu listesinin altındaki pusulaya bas: Keşfet herkese açık sunucuları listeler. Ara, sonra "Katıl"a bas. Elinde davet bağlantısı varsa en alttaki "Davetin mi var? Bağlantıyla katıl"ı kullan.'],
    ['Sunucumu nasıl herkese açık yaparım?', 'Sunucu Ayarları → Genel Görünüm → "Herkese açık sunucu"yu aç, kısa bir açıklama yaz ve kaydet. Artık Keşfet\'te görünür ve herkes davetsiz katılabilir. Beyaz listesi açık olan sunucu listelenmez.'],
    ['Profilimi nasıl renklendiririm?', 'Ayarlar → Profil → "Profil Renkleri". Bir üst ve bir alt renk seç: tüm profil kartın bu renklerle boyanır ve herkes görür. "Kaldır" normal görünüme döndürür.'],
    ['Fotoğrafları klip olarak nasıl paylaşırım?', 'Klipler → "Klip Paylaş" → "Fotoğraf seç". En fazla 20 tane seç; seçtiğin sırayla görünür, birine tıklarsan çıkar. İzleyenler yana kaydırarak bakar (bilgisayarda oklar ya da sol/sağ tuşları).'],
    ['Bir klibi hikayeme nasıl eklerim?', 'Klipte paylaş okuna bas → "Hikayene ekle". Klip 24 saat boyunca hikayende görünür.'],
    ['Akış neye göre sıralanıyor?', 'İnsanların bir klibi ne kadar izlediğine, beğenilere ve yeniliğe göre. Arkadaşlarının paylaştığı, beğendiği ya da yeniden paylaştığı klipler öne çıkar. Her klibin altında neden gösterildiği yazar. "İlgilenmiyorum" dersen o kişiden daha az görürsün.'],
    ['İzleme geçmişimi nasıl silerim?', 'Klipler → "Kliplerim" sekmesinin altındaki "Temizle" düğmesi.'],
  ]],
  ['Hikayeler', [
    ['Hikaye nasıl paylaşırım?', 'Ana sayfanın üstündeki "Hikayen" dairesine bas ve bir fotoğraf ya da video seç (videolar en fazla 30 saniye; uzunsa kesilir). Filtre, parlaklık, kontrast ayarlayabilir; yazı, GIF ve arkadaş etiketi ekleyip sürükleyerek yerleştirebilirsin. "Hikayeyi Paylaş"a basınca 24 saat yayında kalır.'],
    ['Hikayemi kimler görebilir?', 'Yalnızca arkadaşların. Kimlerin gördüğünü kendi hikayeni açıp alttaki "kişi gördü" yazısına basarak görürsün; bu listeyi senden başkası göremez.'],
    ['Bir hikayeye nasıl yanıt veririm?', 'Hikayeyi izlerken alttaki kutuya yaz. Yanıtın o kişiye direkt mesaj olarak gider; mesajın üstünde hangi hikayeye yanıt verdiğin küçük bir kartla görünür.'],
    ['Hikayeyi nasıl paylaşır ya da silerim?', 'Hikayeyi izlerken üstteki üç noktaya bas: "Paylaş" bağlantısını arkadaşlarına ya da gruplarına gönderir (yalnızca hikayeyi görmeye izni olanlar açabilir), "Hikayeyi Sil" kendi hikayeni kaldırır.'],
    ['Renkli halka ne anlama geliyor?', 'Henüz izlemediğin bir hikaye var demek. İzleyince halka soluklaşır.'],
  ]],
  ['Seri ve evcil hayvan', [
    ['Seri nedir?', 'Bir arkadaşınla direkt mesajda, ikinizin de üst üste kaç gün yazdığını sayar. Sohbetin üstünde ateş simgesi ve sayı görünür. Bir gün ikinizden biri yazmazsa seri sıfırlanır.'],
    ['Seri sarı görünüyorsa ne yapmalıyım?', 'Bugün henüz ikiniz de yazmadınız demek. Üzerine gelince kimin yazması gerektiğini söyler.'],
    ['Evcil hayvan nedir, nasıl değiştiririm?', 'Seriyle birlikte büyüyen, ikinizin ortak evcil hayvanı. Sohbetin üstündeki hayvana tıkla: hayvanı, aksesuarını, rengini ve adını seç. İkiniz de değiştirebilirsiniz. İlk günlerde yumurtadır, 7. günde seçtiğin hayvana dönüşür.'],
  ]],
  ['Görünüm ve ayarlar', [
    ['Temayı nasıl değiştiririm?', 'Ayarlar → Temalar. Hazır temalardan birini seç ya da "Özel tema"ya basıp her rengi kendin ayarla. Tema bu cihazda saklanır.'],
    ['Bildirimleri nasıl açar ya da kapatırım?', 'Ayarlar → Bildirimler. Masaüstü bildirimlerini ve sesleri buradan ayarlarsın. Tarayıcı izin isterse "İzin ver"e bas.'],
    ['Tuş ataması nasıl yaparım?', 'Windows uygulamasında Ayarlar → Tuş Atamaları. Susturma, sağırlaştırma ve arama cevaplama için oyun içindeyken de çalışan tuşlar seçebilirsin.'],
    ['Oyun içi arayüz nedir?', 'Windows uygulamasında, oyun oynarken kimin konuştuğunu gösteren ve aramaları oyundan çıkmadan cevaplamanı sağlayan küçük katman. Ayarlar → Oyun İçi Arayüz\'den açılır.'],
    ['Uygulama güncellendiğinde ne yapmalıyım?', 'Üstte "ReTidl güncellendi" çubuğu çıkarsa "Yenile"ye bas. Windows uygulaması için güncelleme penceresi çıkarsa yeni sürümü indirip kur; hesabın açık kalır.'],
  ]],
  ['Hesap, güvenlik ve gizlilik', [
    ['İki faktörlü doğrulamayı nasıl açarım?', 'Ayarlar → Hesabım. Açınca şifreyle girerken e-postana gelen ya da doğrulama uygulamandaki kodu da girersin.'],
    ['Şifremi unuttum, ne yapmalıyım?', 'Giriş ekranında "Şifreni mi unuttun?"a bas; e-postana bir kod gönderilir.'],
    ['Hangi cihazlarda oturumum açık?', 'Ayarlar → Cihazlar. Tanımadığın bir cihazı oradan kapatabilirsin.'],
    ['Birden fazla hesap açabilir miyim?', 'Hayır. Kurallar bir kişiye bir hesap der; yan hesaplar kapatılabilir.'],
    ['Hesabımı nasıl kapatır ya da silerim?', 'Ayarlar → Hesabım. Devre dışı bırakırsan tekrar giriş yapınca geri gelir. Silersen hesap hemen kapanır ve 14 gün sonra kalıcı olarak silinir; o süre içinde giriş yaparsan iptal olur.'],
    ['Birini ya da bir mesajı nasıl bildiririm?', 'Mesaja, kişiye ya da sunucuya sağ tıkla (telefonda basılı tut) ve "Raporla"yı seç. Kliplerde üç noktadan, yorumlarda "Bildir"den. Bildirdiğin kişiye senin bildirdiğin söylenmez.'],
    ['Destek ekibine nasıl yazarım?', 'Ayarlar → Raporlar ve Destek Talepleri → yeni talep. Cevaplar aynı yerde görünür.'],
    ['ReTidl hakkımda neleri saklıyor?', `Hesap bilgilerin, yazdıkların ve paylaştıkların. IP adresin saklanmaz; aramalar kaydedilmez. Ayrıntıların tamamı ${location.host}/privacy sayfasında.`],
  ]],
  ['Diğer', [
    ['Ödüller nedir?', 'Ana sayfa → Ödüller. ReTidl ekibinin açtığı etkinlikler: bir kuralı yerine getirenler (örneğin belirli gün aktif olmak) ödül kazanır ya da çekilişe girer.'],
    ['Duyurular nerede?', 'Ana sayfa → Duyurular. ReTidl\'daki yenilikler burada yayınlanır; okunmamış duyuru varsa yanında nokta olur.'],
    ['Elçi kodu nedir?', 'E-postası olmayanların kayıt olabilmesi için elçilerin verdiği kod. Kayıt ekranında e-posta yerine kodu yazarsın. Elçi olmak istersen destek talebi açabilirsin.'],
    ['Bir şey çalışmıyor, ne yapmalıyım?', 'Önce sayfayı yenile (Ctrl+R; uygulamayı kapatıp aç). Sürerse Ayarlar → Raporlar ve Destek Talepleri\'nden ne yaptığını ve ne olduğunu yaz.'],
  ]],
];

const EN = [
  ['Getting started', [
    ['What is ReTidl?', 'A chat app where you can message friends, make voice and video calls and run servers. No ads, and free to use (the optional Tide tiers add extras). It works in the browser, in the Windows app and in the Android app.'],
    ['What are the icons on the left for?', 'The ReTidl icon at the top is your home: friends and direct messages. The play icon under it is Clips. Below that are the servers you are in. "+" creates or joins a server, and the compass is for joining with an invite.'],
    ['How do I find a person or a chat quickly?', 'On Home, click "Find or start a conversation" at the top and start typing. It searches your friends, groups and server channels.'],
    ['How do I change the language?', 'Open Settings with the gear at the bottom left and go to "Language". Turkish and English are available.'],
    ['How do I use it on my phone?', `There is an Android app: get the APK from the Download page. On an iPhone, open ${location.host} in Safari, tap Share, then "Add to Home Screen". On a phone, swipe right for the list and left for the chat.`],
  ]],
  ['Friends', [
    ['How do I add a friend?', 'Home → Friends → "Add Friend". Type their username and send the request. You are friends once they accept.'],
    ['Where do I see friend requests?', 'Friends → "Pending". The green tick accepts, the cross declines. The number of waiting requests shows as a red badge on the ReTidl icon.'],
    ['How do I remove or block someone?', 'Right-click their name (long-press on a phone) and choose "Remove Friend" or "Block". A blocked person cannot message or call you. People you blocked are listed under Friends → "Blocked".'],
    ['How do I see mutual friends and servers?', 'Open someone\'s profile and press "View Full Profile". The "Mutual Servers" and "Mutual Friends" tabs are there.'],
  ]],
  ['Direct messages and groups', [
    ['How do I message someone?', 'Click the message icon next to them in your friends list, or "Message" on their profile. The chat is added to "Direct Messages" on Home.'],
    ['How do I open a group DM?', 'On Home, click the "+" next to "Direct Messages", pick friends and create it. A group can have up to 15 people. To add someone to a DM that is already open, use the "Add Friends to DM" icon at the top of the chat.'],
    ['How do I rename a group?', 'Click the name at the top of the group chat and type a new one.'],
    ['How do I remove a chat from the list?', 'Hover the chat in the list and press the cross. Messages are not deleted; the chat comes back when that person writes. To leave a group for good, right-click it and choose "Leave Group".'],
    ['What does "Read" mean?', 'In direct messages, "Read" appears under your last message once the other person has seen it. In groups you see the names of those who have.'],
    ["Are my messages end-to-end encrypted?", "Yes, in DMs and group chats. A message is locked on your device and only opens on the devices of the people in the chat; the ReTidl server only keeps scrambled text it cannot read. When the lock at the top of the chat is purple, the chat is encrypted. Server channels are not encrypted, and pictures and files in DMs are not yet."],
    ["How do I turn on encryption? What is the chat PIN?", "Settings → Privacy → End-to-end encryption, or the \"Turn on\" button in a DM. You choose a chat PIN of at least 6 characters. Your key is locked with it and kept, so on a new device you type the PIN to open your old messages. The PIN never leaves your device."],
    ["What if I forget my chat PIN?", "Nobody can open it for you, not even us. \"Forgot your PIN?\" makes a new key: new messages stay encrypted, but old encrypted messages can no longer be opened."],
    ["Can I report an encrypted message?", "Yes. For the messages you report, your app sends only those messages' keys, so the moderation team can read them and nothing else in the chat."],
    ["How do I translate a message in another language?", "Hover the message and press the translate icon (on a phone, long-press it → \"Translate\"). It is shown in your language; \"Show original\" brings back what was written. Messages that are not in your language are translated automatically everywhere (DMs, groups and server channels); the translate icon at the top of a chat turns that off for that chat. Server channels and unencrypted messages are translated through ReTidl with DeepL; encrypted messages are never sent anywhere and are only translated on your device (newer Chrome and Edge on a computer)."],
  ]],
  ['Writing messages', [
    ['How do I tag someone?', 'Type @ in the message box; the people you can mention are listed. Keep typing to narrow it. Use the arrow keys, then Enter or Tab. The person gets a notification.'],
    ['How do I point to a channel?', 'In a server, type # in the message box and pick the channel. In the sent message the channel name is a link that takes you there.'],
    ['How do I use emoji?', 'Two ways. The smiley in the message box opens the emoji picker. Or type with colons: ":smi" shows suggestions, and a full code such as ":smile:" turns into the emoji. This works in comments, server and channel names, announcements: every text box in the app.'],
    ['How do I send a GIF?', 'Press the GIF button in the message box, search and pick one.'],
    ['How do I send a picture?', 'Use the "+" at the left of the message box, drag the picture onto the box, or paste one you copied. A message can carry up to 4 pictures.'],
    ['How do I make a poll?', 'Press the poll icon in the message box. Write the question and 2 to 10 answers, choose single or multiple choice and how long it runs (1 hour to 1 week).'],
    ['How do I reply to, edit or delete a message?', 'Hover the message (long-press on a phone): reply, add reaction, edit and delete appear. With an empty message box, the up arrow opens your last message for editing. You can only edit your own messages.'],
    ['How do I react to a message?', 'Hover the message, press "Add Reaction" and pick an emoji. You can also click an existing reaction to join it.'],
    ['How do I make text bold or italic?', 'You can write **bold**, *italic*, __underlined__, ~~struck through~~, `code` and ||spoiler||. A > at the start of a line makes a quote. Shift+Enter starts a new line.'],
    ['Can the other person see that I am typing?', '"is typing…" shows while there is at least one character in your message box, and goes away when you empty it.'],
  ]],
  ['Calls', [
    ['How do I start a voice or video call?', 'At the top of a DM or group chat, the phone icon starts a voice call and the camera icon a video call. The other person\'s app rings; in the Android app it rings like a real call even when the phone is locked.'],
    ['How do I join voice in a server?', 'Just click a voice channel. To leave, press "Disconnect" at the bottom left.'],
    ['How do I share my screen?', 'In a call, press "Share Your Screen" and choose a screen or window. The Windows app shares the screen\'s sound too.'],
    ['How do I mute my microphone?', 'The microphone icon at the bottom left mutes you; the headphones icon turns off both your microphone and what you hear. In the Windows app you can set keys for these: Settings → Keybinds.'],
    ['Are calls recorded? Can people see my IP address?', 'No. Calls are never recorded or stored. Sound and video travel encrypted through a relay, so people in a call cannot see each other\'s IP address.'],
    ['Sound or microphone does not work. What now?', 'Pick the right microphone and speaker in Settings → Voice & Video. In a browser, check the microphone permission from the lock icon in the address bar. If it continues, refresh the page.'],
  ]],
  ['Servers', [
    ['How do I create a server?', 'Press "+" on the left, choose "Create My Own", give it a name and, if you like, a picture. It starts with one text and one voice channel.'],
    ['How do I join a server?', 'Click the invite link you were sent, or paste it into "+" → "Join a Server". "Scan a QR Code" lets you join with your camera.'],
    ['How do I invite people to my server?', 'Click the server name → "Invite People". You can copy the link, send it to friends with one click, or show its QR code. Invite links never expire.'],
    ['Can I move my Discord server to ReTidl?', 'Yes. "+" → "Migrate server from Discord". Roles, categories, channels and permissions are copied; messages are not. If you want, a "we moved to ReTidl" message is left in the Discord channels and writing there is locked.'],
    ['How do I create channels and categories?', 'Click the server name → "Create Channel" or "Create Category". You can make text, voice and Q&A channels, and drag channels into the order you want.'],
    ['What is a study room (Pomodoro)?', 'Turn on "Study Mode" when creating or editing a voice channel, and everyone in it shares one Pomodoro timer that counts work and break periods in turn.'],
    ['What is a Q&A channel?', 'A channel where questions are opened as posts and answers are voted on. The best-voted answer rises to the top, and the asker can mark the answer that helped as accepted.'],
    ['How do I leave a server?', 'Click the server name → "Leave Server". If you own the server you cannot leave it; you would have to delete it.'],
  ]],
  ['Running a server', [
    ['How do I create and give roles?', 'Server name → Server Settings → Roles → "Create Role". Choose a name, colour and permissions. To give it, press the "+" next to a person on the Members page. Roles higher in the list can manage the ones below.'],
    ['How do I open a channel only to some roles?', 'Right-click the channel → "Edit Channel" → permissions. Seeing, writing, sending pictures and joining voice can be switched per role. That is how you make a read-only announcements channel or a private room.'],
    ['How do I kick, ban or time someone out?', 'Right-click the person, or press the three dots next to them in Server Settings → Members. "Timeout" stops them writing for a while, "Kick" removes them (they can rejoin), "Ban" keeps them out.'],
    ['What is the whitelist?', 'Server Settings → Whitelist. When it is on, only the usernames you list can join with an invite link. You can let people who are not on it leave a "please add me" message; those show on the same page.'],
    ['What is a ban appeal?', 'Someone banned from the server can write an appeal when they try the invite link. Appeals show in Server Settings → Bans: "Accept and Unban" or "Reject". You can turn the feature off on that page.'],
    ["What is server onboarding?", "Server Settings → Onboarding. New members accept the rules first, then answer questions one at a time; the answers they pick give them roles. Until the steps marked \"Required\" are done they can't write or join voice. If you change the rules or the required questions, everyone goes through onboarding again."],
    ['How do I delete my server?', '"Delete Server" at the bottom of Server Settings. Channels and messages are deleted for everyone and cannot be brought back.'],
  ]],
  ['Profile', [
    ['How do I change my picture, banner and name?', 'Settings → Profiles. Display name, pronouns, profile tag, about me, picture and banner are here. GIFs work for the picture and banner. Press "Save" to apply.'],
    ['How do I set a custom status?', 'Click your own name at the bottom left → "Set Custom Status". You can add an emoji and a short text. The same menu sets you online, idle, do not disturb or invisible.'],
    ['How do I add games I love to my profile?', 'Settings → Profiles → "Games I Love" → "+". Search for the game and pick it; its cover comes by itself. Up to 20 games.'],
    ['How do I add films and series I love?', 'Settings → Profiles → "Films and Series I Love" → "+". Search by title or pick from this week\'s popular ones. Up to 20.'],
    ['How does "Playing" appear?', 'The Windows app notices when you open a game it knows and shows a "Playing" card with the time on your profile. Turn it off, or teach it a game it does not know, in Settings → Game Activity. Only the game\'s name is shared.'],
    ['What are profile likes?', 'Your friends can like or dislike your profile. To hide the number, turn on "Hide likes" in Settings → Profiles.'],
    ['What do the badges mean?', 'Hover a badge to see its name. For example, Early Supporter goes to the first 50 people who joined ReTidl; others come from awards or from being an ambassador.'],
  ]],
  ['Clips', [
    ['What are Clips and where are they?', 'A feed of short vertical videos. Press the play icon right under the ReTidl icon on the left. Scroll down, use the arrow keys or the arrows on the right to move to the next clip.'],
    ['How do I answer a message quickly on my phone?', 'Swipe the message to the right and let go: the reply box opens on that message.'],
    ['Can I like a story or answer it with a GIF?', 'Yes. While watching a friend\'s story, press the heart to like it, or "GIF" in the reply box to answer with a GIF. Only the owner sees who liked their story, in the "seen" list.'],
    ['Can my profile picture be a GIF?', 'Yes. Choose a GIF of up to 2 MB as your profile picture and it stays animated.'],
    ['How do I make and send stickers?', 'In any chat press the sticker button next to GIF. Under "My stickers" press "+" and choose a picture: it becomes your sticker (up to 30), and you can use it in every chat. The stickers of the servers you are in are listed below yours. Click a sticker to send it. Server stickers are added in Server Settings → Stickers.'],
    ['How do I tag someone in my bio?', 'Settings → Profile → About Me: write @ and their username (suggestions show your friends first). Everyone who opens your profile sees the name and can click it to open that profile. A friend you tag gets a notice in your DM.'],
    ['How do I add custom emoji to my server?', 'Server Settings → Emoji → "Upload Emoji" (you need "Manage Server"). Up to 50 per server. Rename one by typing in its box. Members use them by writing :name: or from the emoji button, where the server has its own section at the top.'],
    ['How do I copy a server?', 'Click the server name above the channels (or right-click the server icon) → "Copy Server". You get a new server that you own with the same categories, channels, roles and channel permissions. Members, messages, bans and invites are not copied. You need the "Manage Server" permission in the original.'],
    ['How do I change my username?', 'Settings → My Account → "Edit" next to Username. Type the new one and your password. You can do this once every 14 days; your old username is kept for you for those 14 days.'],
    ['How do I find servers to join?', 'Press the compass at the bottom of the server list on the left: Discover lists the public servers. Search, then press "Join". If you have an invite link instead, use "Have an invite? Join with a link" at the bottom.'],
    ['How do I make my server public?', 'Server Settings → Overview → turn on "Public server", write a short description and save. It then shows in Discover and anyone can join without an invite. A server with its whitelist on is not listed.'],
    ['How do I colour my profile?', 'Settings → Profile → "Profile Colors". Pick a top and a bottom colour: your whole profile card is tinted with them, and everyone sees it. "Remove" brings back the normal look.'],
    ['How do I post photos as a clip?', 'Clips → "Post a Clip" → "Choose photos". Pick up to 20; they show in the order you picked them, and a click on one takes it out. People swipe sideways through them (arrows or the left/right keys on a PC).'],
    ['How do I post a clip?', 'Clips → "Post a Clip". Up to 60 seconds and 60 MB. New accounts can post after their first 12 hours. Every clip is visible only to you until a moderator approves it.'],
    ['Why does my clip say "In review"?', 'Clips from new uploaders are watched by a moderator first. Once approved it shows in the feed and on your profile. If it is rejected, the reason is in the "My Clips" tab.'],
    ['How do liking, commenting and reposting work?', 'The column at the right of a clip: the heart likes it (click the number to see who liked it), the speech bubble opens comments, the two arrows repost it (with your own words if you like), and the arrow sends it to friends or groups.'],
    ['What can I do in comments?', 'Like a comment, answer it with "Reply", or report it with "Report". On your own clip you can "Pin" a comment to the top. You can delete your own comments, and any comment on your own clip.'],
    ['How do I add a clip to my story?', 'On the clip press the share arrow → "Add to your story". The clip shows in your story for 24 hours.'],
    ['How is the feed ordered?', 'By how much of a clip people watch, by likes and by how new it is. Clips your friends posted, liked or reposted are moved up. Under each clip it says why you are seeing it. "Not interested" shows you less from that person.'],
    ['How do I clear my watch history?', 'Clips → the "Clear" button at the bottom of the "My Clips" tab.'],
  ]],
  ['Stories', [
    ['How do I post a story?', 'Press the "Your story" circle at the top of Home and choose a photo or a video (videos up to 30 seconds; a longer one is cut). You can set a filter, brightness and contrast, and add text, GIFs and friend mentions that you drag into place. "Share Story" puts it up for 24 hours.'],
    ['Who can see my story?', 'Only your friends. To see who watched, open your own story and press "seen" at the bottom; nobody but you can see that list.'],
    ['How do I reply to a story?', 'Type in the box at the bottom while watching it. Your reply reaches that person as a direct message, with a small card above it showing which story it answers.'],
    ['How do I share or delete a story?', 'While watching, press the three dots at the top: "Share" sends its link to friends or groups (only people allowed to see the story can open it), and "Delete Story" removes your own.'],
    ['What does the coloured ring mean?', 'There is a story you have not watched yet. Once you watch it the ring fades.'],
  ]],
  ['Streak and pet', [
    ['What is a streak?', 'In a direct message with a friend it counts how many days in a row you both wrote. A flame and the number show at the top of the chat. If either of you skips a day, it starts over.'],
    ['The streak is yellow. What should I do?', 'You have not both written yet today. Hover it to see whose turn it is.'],
    ['What is the pet and how do I change it?', 'A pet the two of you share, which grows with the streak. Click it at the top of the chat to choose the animal, its accessory, colour and name. Either of you can change it. It is an egg for the first days and becomes the animal you chose on day 7.'],
  ]],
  ['Looks and settings', [
    ['How do I change the theme?', 'Settings → Themes. Pick one of the ready-made themes, or press "Custom theme" and set every colour yourself. The theme is saved on this device.'],
    ['How do I turn notifications on or off?', 'Settings → Notifications. Desktop notifications and sounds are set here. If the browser asks for permission, press "Allow".'],
    ['How do I set keybinds?', 'In the Windows app, Settings → Keybinds. You can choose keys for mute, deafen and answering calls that work even inside a game.'],
    ['What is the game overlay?', 'In the Windows app, a small layer that shows who is talking while you play and lets you answer calls without leaving the game. Turn it on in Settings → Game Overlay.'],
    ['What should I do when the app is updated?', 'If a "ReTidl was updated" bar appears at the top, press "Refresh". If the Windows app shows an update window, download and install the new version; you stay logged in.'],
  ]],
  ['Account, safety and privacy', [
    ['How do I turn on two-factor authentication?', 'Settings → My Account. With it on, logging in with your password also asks for a code from your email or your authenticator app.'],
    ['I forgot my password. What now?', 'Press "Forgot your password?" on the login screen; a code is sent to your email.'],
    ['Which devices am I logged in on?', 'Settings → Devices. You can log out a device you do not recognise from there.'],
    ['Can I have more than one account?', 'No. The rules say one person, one account; extra accounts can be closed.'],
    ['How do I disable or delete my account?', 'Settings → My Account. A disabled account comes back when you log in again. A deleted account is closed at once and permanently removed after 14 days; logging in during that time cancels it.'],
    ['How do I report a person or a message?', 'Right-click the message, person or server (long-press on a phone) and choose "Report". On clips use the three dots, on comments "Report". The person is never told who reported them.'],
    ['How do I write to the support team?', 'Settings → Reports & Tickets → new ticket. Answers appear in the same place.'],
    ['What does ReTidl keep about me?', `Your account details and what you write and post. Your IP address is not stored and calls are not recorded. The full details are at ${location.host}/privacy.`],
  ]],
  ['Other', [
    ['What are Awards?', 'Home → Awards. Events run by the ReTidl team: people who meet a rule (for example being active for some days) win a prize or enter a draw.'],
    ['Where are Announcements?', 'Home → Announcements. News about ReTidl is posted here; a dot shows when there is one you have not read.'],
    ['What is an ambassador code?', 'A code ambassadors give out so people without an email address can sign up. You type it instead of an email on the sign-up screen. To become an ambassador, open a support ticket.'],
    ['Something is not working. What should I do?', 'Refresh first (Ctrl+R, or close and reopen the app). If it continues, write what you did and what happened in Settings → Reports & Tickets.'],
  ]],
];

export const HELP = { tr: TR, en: EN };
export const helpCount = () => (HELP[LANG] || EN).reduce((n, [, qs]) => n + qs.length, 0);

/** the Help window: every question by topic, and a search over all of them */
export function openHelp() {
  const topics = HELP[LANG] || EN;
  let topic = -1; // -1 = all
  const m = modal({
    title: 'Help',
    cls: 'help-modal',
    onSubmit: () => false, // Enter in the search box must not close the window
    footer: false,
    body: `<input class="input search" data-help-q data-no-emoji placeholder="${esc(t('Search the help…'))}" autocomplete="off" spellcheck="false">
      <div class="help-topics"><button type="button" class="on" data-topic="-1">${t('All')}</button>${topics.map(([name], i) => `<button type="button" data-topic="${i}" data-nt>${esc(name)}</button>`).join('')}</div>
      <div class="help-list"></div>
      <p class="field-hint help-foot">${t('Could not find it? Settings → Reports & Tickets reaches the ReTidl team.')}</p>`,
  });
  const list = $('.help-list', m.el);
  const draw = () => {
    const q = $('[data-help-q]', m.el).value.trim().toLocaleLowerCase(LANG === 'tr' ? 'tr-TR' : 'en');
    const words = q.split(/\s+/).filter(Boolean);
    const hit = (text) => words.every((w) => text.toLocaleLowerCase(LANG === 'tr' ? 'tr-TR' : 'en').includes(w));
    let n = 0;
    list.innerHTML = topics.map(([name, qs], i) => {
      if (!q && topic !== -1 && topic !== i) return '';
      const rows = qs.filter(([question, answer]) => !q || hit(question + ' ' + answer));
      n += rows.length;
      return rows.length ? `<h4 data-nt>${esc(name)}</h4>${rows.map(([question, answer]) => `<details ${q && rows.length <= 3 ? 'open' : ''}><summary data-nt>${esc(question)}${icon('chevronDown', 18)}</summary><p data-nt>${esc(answer)}</p></details>`).join('')}` : '';
    }).join('') || `<div class="cm-empty">${t('Nothing found. Try other words.')}</div>`;
    $('.help-topics', m.el).hidden = !!q;
  };
  m.el.addEventListener('input', (e) => { if (e.target.matches('[data-help-q]')) draw(); });
  m.el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-topic]');
    if (!b) return;
    topic = +b.dataset.topic;
    $$('[data-topic]', m.el).forEach((x) => x.classList.toggle('on', x === b));
    draw();
    list.scrollTop = 0;
  });
  m.form.addEventListener('submit', (e) => e.preventDefault());
  draw();
}
