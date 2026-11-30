/*
  PROGRAMLAR — spor, diyet ve alışveriş içeriği yalnızca bu dosyada durur.

  - Spor kişiye özeldir: profiles.<kişi>.workout
    Her hareket: ad, set/tekrar bilgisi ve (i) baloncuğunda çıkan "nasıl yapılır" metni.
  - Diyet ortaktır: diet. Yemek aynıdır; porsiyon ve kalori kişiye göre değişir.
    only: 'furkan' yalnızca o kişiye görünür; optional: true olan madde ilerlemeye sayılmaz.
  - Her program bir sürüm listesidir. Sürüm ya haftalıktır
      { from: 'YYYY-AA-GG', week: { pazartesi: ..., sali: ... } }
    ya da from tarihinden başlayıp dönen bir döngüdür
      { from: 'YYYY-AA-GG', cycle: [1. gün, 2. gün, ...] }
    Program değişince eskisini silmeden yeni bir sürüm eklenir; böylece geçmiş
    günler o gün geçerli olan programla görünmeye devam eder.
  - Sporda boş bırakılan gün (null ya da yazılmamış) dinlenme günüdür.
  - shopping: diyet döngüsüyle aynı gün başlar; her hafta için iki kişilik liste.

  Kalori hesabı (yaklaşık):
    İrem   30 y, 168 cm, 66 kg → günlük harcama ≈ 1950–2000, hedef ≈ 1450 kcal
    Furkan 28 y, 180 cm, 90 kg → günlük harcama ≈ 2750–2850, hedef ≈ 2100–2250 kcal
*/
(function () {
  var BASLANGIC = '2026-12-01'; // Salı

  function ex(name, detail, how) { return { name: name, detail: detail, how: how || '' }; }
  function meal(slot, dish, irem, iremKcal, furkan, furkanKcal) {
    return { name: slot, dish: dish, detail: { irem: irem, furkan: furkan }, kcal: { irem: iremKcal, furkan: furkanKcal } };
  }

  // ================= HAREKETLER NASIL YAPILIR =================
  var N = {
    isinma: 'Amaç nabzı yükseltmek ve eklemleri açmak. Hafif tempoda başla; mobilite hareketlerini yavaş ve kontrollü yap, zorlamadan.',
    gobletSquat: 'Dambılı iki elle göğsünün önünde dik tut. Ayaklar omuz genişliğinde, uçlar hafif dışa. Kalçanı geriye ve aşağı indir; dizler ayak uçlarıyla aynı yöne baksın, göğsün dik kalsın. Topuklardan iterek kalk.',
    rdl: 'Ayaklar kalça genişliğinde, dizler hafif bükülü. Sırtın düz kalacak şekilde kalçanı geriye iterek öne eğil; ağırlık bacaklarına yakın insin. Bacak arkasında gerginlik hissedince kalçanı sıkarak doğrul. Belini yuvarlama.',
    kalcaKoprusu: 'Sırtüstü yat, dizler bükülü, ayaklar kalçana yakın. Topuklardan iterek kalçanı kaldır; omuz, kalça ve diz düz bir çizgi olsun. Üstte kalçanı sık, belini aşırı çukurlaştırma, yavaşça in.',
    tekKolRow: 'Bir elini ve aynı taraftaki dizini bench\'e koy; sırtın düz ve yere paralel olsun. Diğer elinle dambılı, dirseğin gövdene yakın kalacak şekilde beline doğru çek. Üstte kürek kemiğini sık, kontrollü indir.',
    dizUstuSinav: 'Dizler yerde, eller omuzdan biraz geniş. Baştan dize vücut düz bir çizgi olsun, kalçan havada kalmasın. Göğsünü yere yaklaştır; dirsekler gövdeyle yaklaşık 45 derece açı yapsın. İterek kalk.',
    plank: 'Dirsekler omuzların altında, ayak uçlarında dur. Baştan topuğa düz bir çizgi; karnını ve kalçanı sık. Kalça ne düşsün ne havaya kalksın. Nefesini tutma.',
    egimliYuruyus: 'Koşu bandının eğimini yükselt ve tutunmadan yürü. Tempo nefesini hızlandırmalı ama konuşabilmelisin. Tutunmak zorunda kalıyorsan eğimi ya da hızı düşür.',
    esneme: 'Her esnemeyi 20–30 saniye tut, yaylanma. Hafif gerginlik hisset, ağrı hissetme. Nefesini yavaş ve derin al.',
    dambilBench: 'Bench\'e sırtüstü yat, ayaklar yerde. Dambıllar göğüs hizasında, dirsekler gövdeyle yaklaşık 45 derece. Yukarı it, kollar tam kilitlenmeden dur, kontrollü indir. Kürek kemiklerini bench\'e bastır.',
    dambilRowIki: 'Dizler hafif bükülü, kalçadan öne eğil; sırtın düz. Dambılları, dirsekler gövdeye yakın kalacak şekilde beline doğru çek; kürek kemiklerini birbirine yaklaştır, yavaş indir. Gövdeni sallama.',
    omuzPress: 'Bench\'e dik otur. Dambıllar kulak hizasında, avuçlar öne baksın. Başının üstüne doğru it, kontrollü indir. Belini çukurlaştırma, karnını sıkı tut.',
    tersAcis: 'Kalçadan öne eğil, sırt düz, dambıllar aşağıda. Dirsekler hafif bükülü, kollarını yanlara kanat gibi aç. Kürek kemiklerini sık, yavaş indir. Hafif ağırlıkla yap, omuzlarını kulaklarına çekme.',
    hipThrust: 'Kürek kemiklerinin altını bench\'e yasla, ayaklar yerde, dizler bükülü. Ağırlığı kalça kemiğinin üstüne koy (altına havlu koyabilirsin). Topuklardan iterek kalçanı kaldır; üstte gövden yere paralel olsun, kalçanı sık.',
    birdDog: 'Eller ve dizler üzerinde dur. Sağ kolunu öne, sol bacağını geriye aynı anda uzat; bel ve kalça sabit kalsın. 2 saniye tut, yavaşça dön ve diğer tarafla tekrarla.',
    deadBug: 'Sırtüstü yat, kollar tavana, dizler 90 derece havada. Belini yere bastır. Sağ kolunu geriye, sol bacağını öne doğru yere yaklaştır; bel yerden kalkmasın. Dön ve taraf değiştir.',
    bisikletInterval: '1 dakika zorlanacağın hızda çevir (konuşmak güçleşsin), 1 dakika rahat tempoya dön. Hızlı kısımda direnci artır, yavaş kısımda düşür.',
    sumoSquat: 'Ayaklar omuzdan geniş, uçlar dışa dönük. Dambılı iki elle önünde, aşağıda tut. Dizler ayak uçları yönünde açılarak çök, sırt dik kalsın. Topuklardan iterek kalk, üstte kalçanı sık.',
    geriyeLunge: 'Ayakta dik dur. Bir ayağını geriye at, iki diz de yaklaşık 90 derece olana kadar in; öndeki diz ayak ucunu çok geçmesin. Öndeki topuktan iterek başa dön. Gövden dik kalsın.',
    stepUp: 'Bir ayağını bench\'e tam bas. O bacağın gücüyle yukarı çık, arkadaki ayakla itme. Yukarıda dik dur, aynı bacakla kontrollü in. Bench\'in kaymadığından emin ol.',
    yanaAcis: 'Ayakta, dambıllar yanlarda. Dirsekler hafif bükülü, kollarını omuz hizasına kadar yanlara kaldır. Yavaş indir. Gövdeni sallama, omuzlarını kulaklarına çekme.',
    curl: 'Ayakta, dirsekler gövdeye yapışık. Dambılları avuçlar yukarı bakacak şekilde omuza doğru kıvır, üstte sık, yavaş indir. Dirsekler öne arkaya oynamasın, belden sallanma.',
    benchDips: 'Bench\'in kenarına ellerinle tutun, kalçan bench\'in önünde. Dirseklerini geriye doğru bükerek in (yaklaşık 90 derece), iterek kalk. Omuzlarını kulaklarından uzak tut. Zor gelirse dizlerini bük, kolay gelirse bacaklarını uzat.',
    superman: 'Yüzüstü yat, kollar önde uzatılmış. Kollarını, göğsünü ve bacaklarını aynı anda yerden hafifçe kaldır, 2 saniye tut, yavaş indir. Boynunu geriye kırma, yere bak.',
    yanPlank: 'Yan yat, dirsek omzun altında. Kalçanı kaldır; baş, kalça ve ayak düz bir çizgi olsun. Kalçanı düşürme. Zor gelirse alttaki dizini yere koy.',
    yuruKos: '2 dakika tempolu yürü, 1 dakika hafif koş; süre bitene kadar tekrarla. Koşarken nefes nefese kalmamalısın. Dizlerinde ağrı olursa yalnızca eğimli yürüyüş yap.',
    barfiks: 'Barı omuzdan biraz geniş, avuçlar karşıya bakacak şekilde tut. Önce kürek kemiklerini aşağı çek, sonra çenen barı geçene kadar kendini çek; kontrollü in. Henüz çekemiyorsan negatif çalış: sandalyeyle yukarı çık ve 3–5 saniyede yavaşça in.',
    chinUp: 'Barı omuz genişliğinde, avuçlar sana bakacak şekilde tut. Göğsünü bara doğru çek, çenen barı geçsin, kontrollü in. Çekemiyorsan negatif çalış: yukarıdan başla ve 3–5 saniyede in.',
    deadlift: 'Bar ayak ortasının üzerinde, ayaklar kalça genişliğinde. Kalçadan eğilip barı tut; sırt düz, göğüs dik. Yeri ayaklarınla iterek kalk; bar bacaklarına yakın yükselsin, üstte dik dur. Aynı yoldan indir. Belin yuvarlanıyorsa ağırlığı düşür.',
    ohp: 'Barı omuzdan biraz geniş tut, köprücük kemiklerinin üstünden başlat. Karnını ve kalçanı sık, barı başının üstüne düz bir çizgide it. Belini geriye yatırma.',
    barbellRow: 'Barı omuz genişliğinde tut; dizler hafif bükülü, kalçadan yaklaşık 45 derece öne eğil, sırt düz. Barı göbeğine doğru çek; dirsekler gövdeye yakın, kürek kemiklerini sık. Kontrollü indir, gövdenle savurma.',
    bulgarian: 'Bench\'in bir adım önünde dur, arka ayağının üstünü bench\'e koy. Öndeki bacağınla, dizin 90 dereceye gelene kadar in. Öndeki topuktan iterek kalk. Dengeyi bulmak için önce ağırlıksız dene.',
    sinav: 'Eller omuzdan biraz geniş, vücut baştan topuğa düz. Göğsünü yere (ya da şınav tahtasına) yaklaştır; dirsekler gövdeyle yaklaşık 45 derece. İterek kalk. Kalçan düşmesin, karnın sıkı kalsın.',
    asilarakDiz: 'Barfiks demirine asıl, kollar düz. Sallanmadan dizlerini göğsüne doğru çek, üstte karnını sık, yavaşça indir. Hız kullanma.',
    ayakBenchSinav: 'Ayak uçların bench\'te, eller yerde omuzdan biraz geniş. Vücut düz, karın sıkı. Göğsünü yere yaklaştır, iterek kalk. Normal şınavdan zordur; bel çukurlaşıyorsa normal şınava dön.',
    tricepsExt: 'Tek dambılı iki elle başının üstünde tut. Dirsekler öne ve yukarı baksın, yalnızca ön kolların hareket etsin: dambılı ensenin arkasına indir, yukarı it. Dirseklerini yana açma.',
    russianTwist: 'Yere otur, dizler bükülü, gövden hafif geriye yatık, sırt düz. Ellerini (ya da bir dambılı) göğsünün önünde tut ve gövdeni sağa sola çevir. Her dönüş 1 tekrar sayılır.',
    bwSquat: 'Ayaklar omuz genişliğinde, kollar önde. Kalçanı geriye ve aşağı indir; uylukların yere paralel olsun, topuklar yerden kalkmasın. Kalk ve üstte kalçanı sık.',
    asilma: 'Barfiks demirine omuz genişliğinde asıl; kollar düz, ayaklar yerden kesik. Omuzlarını kulaklarından hafifçe uzaklaştır ve bekle. Sırtı ve omurgayı rahatlatır, kavramayı güçlendirir.',
    tempoluYuruyus: 'Rahat ama tempolu yürü: nefesin hızlansın, yine de konuşabilesin. Dışarıda ya da koşu bandında yapabilirsin.',
  };

  // ================= İREM: bir gün spor, bir gün dinlenme (A, B, C sırayla) =================
  var iremNot = 'Ağırlığı son 2 tekrar zorlayacak şekilde seç; hepsi rahat geliyorsa bir sonraki sefer artır. Setler arası 60 sn dinlen.';

  var iremA = {
    title: 'A günü · Alt vücut ve core',
    note: iremNot,
    items: [
      ex('Isınma', '5 dk kondisyon bisikleti (hafif) + 3 dk kedi-deve, kalça çevirme, kol çevirme', N.isinma),
      ex('Goblet squat', '3 set × 12 tekrar · tek dambılı göğsünde tut', N.gobletSquat),
      ex('Romanian deadlift (dambıllı)', '3 × 12 · sırt düz, kalçadan eğil', N.rdl),
      ex('Kalça köprüsü', '3 × 15 · üstte 2 sn sık', N.kalcaKoprusu),
      ex('Tek kol dambıl row', '3 × 12 (her kol) · bir elin ve dizin bench\'te', N.tekKolRow),
      ex('Diz üstü şınav', '3 × 8–10 · şınav tahtasında', N.dizUstuSinav),
      ex('Plank', '3 × 30 sn', N.plank),
      ex('Kardiyo: eğimli yürüyüş', '12 dk koşu bandı · eğim %4–6, tempolu', N.egimliYuruyus),
      ex('Esneme', '5 dk · kalça önü, göğüs açma, çocuk pozu, boyun', N.esneme),
    ],
  };

  var iremB = {
    title: 'B günü · Üst vücut ve duruş',
    note: iremNot,
    items: [
      ex('Isınma', '5 dk koşu bandında tempolu yürüyüş + 3 dk omuz ve sırt mobilitesi', N.isinma),
      ex('Dambıl bench press', '3 × 10–12 · bench\'te sırtüstü', N.dambilBench),
      ex('Öne eğilerek dambıl row', '3 × 12 · iki kol birlikte', N.dambilRowIki),
      ex('Oturarak omuz press', '3 × 10', N.omuzPress),
      ex('Ters açış (reverse fly)', '3 × 12 · hafif ağırlık, kürek kemiklerini sık', N.tersAcis),
      ex('Hip thrust', '3 × 12 · sırtın bench\'te, ağırlık kalçanın üstünde', N.hipThrust),
      ex('Bird-dog', '3 × 10 (her taraf)', N.birdDog),
      ex('Dead bug', '3 × 10 (her taraf)', N.deadBug),
      ex('Kardiyo: bisiklet interval', '10 dk · 1 dk hızlı / 1 dk yavaş', N.bisikletInterval),
      ex('Esneme', '5 dk · göğüs, omuz, üst sırt, boyun', N.esneme),
    ],
  };

  var iremC = {
    title: 'C günü · Tüm vücut',
    note: iremNot,
    items: [
      ex('Isınma', '5 dk kondisyon bisikleti + 3 dk mobilite', N.isinma),
      ex('Sumo squat (dambıllı)', '3 × 12', N.sumoSquat),
      ex('Geriye lunge', '3 × 10 (her bacak) · istersen dambıllı', N.geriyeLunge),
      ex('Step-up', '3 × 10 (her bacak) · bench\'e çık, kontrollü in', N.stepUp),
      ex('Yana açış (lateral raise)', '3 × 12 · hafif ağırlık', N.yanaAcis),
      ex('Dambıl curl', '3 × 12', N.curl),
      ex('Bench dips', '3 × 10 · eller bench\'te, dirsekler geriye', N.benchDips),
      ex('Superman', '3 × 12 · üstte 2 sn bekle', N.superman),
      ex('Yan plank', '3 × 20 sn (her taraf)', N.yanPlank),
      ex('Kardiyo: yürü-koş', '15 dk koşu bandı · 2 dk tempolu yürüyüş / 1 dk hafif koşu', N.yuruKos),
      ex('Esneme', '5 dk · kalça, bacak arkası, bel, boyun', N.esneme),
    ],
  };

  // ================= FURKAN: her gün tüm vücut + kardiyo =================
  // A, B, C sırayla döner; Pazar aynı kalıbın ağırlıksız, hafif hâlidir.
  var furkanNot = 'Ağırlığı son 1–2 tekrar zorlayacak şekilde seç; form bozuluyorsa düşür. Setler arası 60–90 sn. Her gün çalıştığın için hiçbir sette tükenene kadar gitme.';

  var furkanA = {
    title: 'Tüm vücut A · Squat, bench, barfiks',
    note: furkanNot,
    items: [
      ex('Isınma', '5 dk bisiklet + eklem mobilitesi + ilk hareketlere 1–2 hafif set', N.isinma),
      ex('Goblet squat', '4 set × 10 tekrar · ağır tek dambıl', N.gobletSquat),
      ex('Dambıl bench press', '4 × 8–10', N.dambilBench),
      ex('Barfiks', '4 × yapabildiğin kadar · 1 tekrar kala bırak; çekemiyorsan 5 negatif', N.barfiks),
      ex('Romanian deadlift (uzun demir)', '3 × 10', N.rdl),
      ex('Oturarak dambıl omuz press', '3 × 10', N.omuzPress),
      ex('Plank', '3 × 45 sn', N.plank),
      ex('Kardiyo: eğimli yürüyüş', '25 dk koşu bandı · eğim %5–8', N.egimliYuruyus),
      ex('Esneme', '5 dk · tüm vücut', N.esneme),
    ],
  };

  var furkanB = {
    title: 'Tüm vücut B · Deadlift, omuz, row',
    note: furkanNot,
    items: [
      ex('Isınma', '5 dk bisiklet + kalça ve sırt mobilitesi + ilk hareketlere 1–2 hafif set', N.isinma),
      ex('Deadlift (uzun demir)', '4 × 6–8 · önce teknik, sonra ağırlık', N.deadlift),
      ex('Ayakta overhead press (uzun demir)', '4 × 8', N.ohp),
      ex('Öne eğilerek barbell row', '4 × 8–10', N.barbellRow),
      ex('Bulgarian split squat', '3 × 10 (her bacak) · arka ayak bench\'te', N.bulgarian),
      ex('Şınav', '3 × yapabildiğin kadar · 1–2 tekrar kala bırak, şınav tahtasında', N.sinav),
      ex('Asılarak diz çekme', '3 × 10–12 · barfiks demirinde', N.asilarakDiz),
      ex('Kardiyo: bisiklet interval', '20 dk · 1 dk hızlı / 1 dk yavaş', N.bisikletInterval),
      ex('Esneme', '5 dk · tüm vücut', N.esneme),
    ],
  };

  var furkanC = {
    title: 'Tüm vücut C · Lunge, chin-up, kalça',
    note: furkanNot,
    items: [
      ex('Isınma', '5 dk bisiklet + kalça ve omuz mobilitesi', N.isinma),
      ex('Geriye lunge (dambıllı)', '3 × 12 (her bacak)', N.geriyeLunge),
      ex('Chin-up (ters tutuş barfiks)', '4 × yapabildiğin kadar · çekemiyorsan 5 negatif', N.chinUp),
      ex('Ayaklar bench\'te şınav', '3 × 10–12', N.ayakBenchSinav),
      ex('Hip thrust (uzun demir)', '3 × 12 · sırtın bench\'te', N.hipThrust),
      ex('Tek kol dambıl row', '3 × 10 (her kol)', N.tekKolRow),
      ex('Yana açış (lateral raise)', '3 × 12–15', N.yanaAcis),
      ex('Dambıl curl', '2 × 12', N.curl),
      ex('Baş üstü triceps extension', '2 × 12 · tek dambıl, iki elle', N.tricepsExt),
      ex('Russian twist', '3 × 20', N.russianTwist),
      ex('Kardiyo: yürü-koş', '20 dk koşu bandı · 2 dk yürüyüş / 1 dk koşu', N.yuruKos),
      ex('Esneme', '5 dk · tüm vücut', N.esneme),
    ],
  };

  var furkanHafif = {
    title: 'Hafif tüm vücut · Vücut ağırlığı ve uzun kardiyo',
    note: 'Bugün ağırlık yok; vücut toparlanırken hareket etmeye devam ediyorsun. Beş hareketi sırayla yap, 3 tur; turlar arası 90 sn dinlen.',
    items: [
      ex('Isınma', '5 dk bisiklet + mobilite', N.isinma),
      ex('Vücut ağırlığıyla squat', '3 tur × 15', N.bwSquat),
      ex('Şınav', '3 tur × 12', N.sinav),
      ex('Barfikste asılma', '3 tur × 30 sn', N.asilma),
      ex('Kalça köprüsü', '3 tur × 15', N.kalcaKoprusu),
      ex('Plank', '3 tur × 40 sn', N.plank),
      ex('Kardiyo: tempolu yürüyüş', '40–45 dk · dışarıda ya da koşu bandında', N.tempoluYuruyus),
      ex('Esneme ve mobilite', '15 dk · tüm vücut', N.esneme),
    ],
  };

  var furkanHafta = {
    sali: furkanA,
    carsamba: furkanB,
    persembe: furkanC,
    cuma: furkanA,
    cumartesi: furkanB,
    pazar: furkanHafif,
    pazartesi: furkanC,
  };

  // ================= ORTAK DİYET: 14 günlük döngü =================
  // Döngü Salı başlar: 1. gün Salı, 6. ve 13. gün Pazar.
  var kahvaltilar = [
    meal('Kahvaltı', 'Menemen',
      '2 yumurtalı menemen (1 tatlı kaşığı zeytinyağı), 40 g beyaz peynir, 2 ince dilim tam buğday ekmeği, domates-salatalık', 500,
      '3 yumurtalı menemen (2 tatlı kaşığı zeytinyağı), 60 g beyaz peynir, 3 dilim tam buğday ekmeği, domates-salatalık', 760),
    meal('Kahvaltı', 'Haşlanmış yumurtalı kahvaltı tabağı',
      '2 haşlanmış yumurta, 40 g beyaz peynir, 5 zeytin, 1 ceviz, 2 ince dilim tam buğday ekmeği, domates-salatalık-yeşillik', 490,
      '3 haşlanmış yumurta, 60 g beyaz peynir, 8 zeytin, 2 ceviz, 3 dilim tam buğday ekmeği, domates-salatalık-yeşillik', 750),
    meal('Kahvaltı', 'Muzlu cevizli yulaf lapası ve yumurta',
      '50 g yulaf ezmesi + 1 su bardağı süt, 1 küçük muz, 2 ceviz, tarçın; yanında 1 haşlanmış yumurta', 490,
      '80 g yulaf ezmesi + 1,5 su bardağı süt, 1 muz, 3 ceviz, tarçın; yanında 2 haşlanmış yumurta', 770),
    meal('Kahvaltı', 'Kaşarlı omlet',
      '2 yumurta + 30 g kaşarla omlet (1 tatlı kaşığı tereyağı), 5 zeytin, 2 ince dilim tam buğday ekmeği, domates-salatalık', 500,
      '3 yumurta + 50 g kaşarla omlet (1 tatlı kaşığı tereyağı), 5 zeytin, 3 dilim tam buğday ekmeği, domates-salatalık', 710),
    meal('Kahvaltı', 'Çılbır',
      '2 yumurtalı çılbır (150 g sarımsaklı yoğurt, 1 tatlı kaşığı tereyağı, pul biber), 5 zeytin, 2 ince dilim tam buğday ekmeği, yeşillik', 490,
      '3 yumurtalı çılbır (200 g sarımsaklı yoğurt, 2 tatlı kaşığı tereyağı, pul biber), 5 zeytin, 3 dilim tam buğday ekmeği, yeşillik', 710),
    meal('Kahvaltı', 'Pazar kahvaltısı',
      '2 sahanda yumurta (1 tatlı kaşığı tereyağı), 30 g beyaz peynir, 5 zeytin, 1 tatlı kaşığı bal, 2 ceviz, 2 ince dilim tam buğday ekmeği, söğüş', 550,
      '3 sahanda yumurta (1 tatlı kaşığı tereyağı), 50 g beyaz peynir, 30 g kaşar, 8 zeytin, 1 tatlı kaşığı bal, 3 ceviz, 2 dilim tam buğday ekmeği, söğüş', 830),
    meal('Kahvaltı', 'Kaşarlı tost ve yumurta',
      '1 tost (2 dilim tam buğday ekmeği, 40 g kaşar), 1 haşlanmış yumurta, 5 zeytin, domates-salatalık, 1 bardak ayran', 490,
      '2 tost (4 dilim tam buğday ekmeği, 70 g kaşar), 2 haşlanmış yumurta, domates-salatalık, 1 bardak ayran', 780),
  ];

  var araOgunler = [
    meal('Ara öğün', 'Elma, badem, ayran',
      '1 elma, 15 çiğ badem, 1 bardak ayran', 260,
      '1 elma, 25 çiğ badem, 1 büyük bardak ayran', 365),
    meal('Ara öğün', 'Muzlu yoğurt',
      '200 g yoğurt, 1 küçük muz, 1 ceviz, tarçın', 230,
      '250 g yoğurt, 1 muz, 3 yemek kaşığı yulaf ezmesi, 2 ceviz', 400),
    meal('Ara öğün', 'Ayran, leblebi, mandalina',
      '1 bardak ayran, 40 g sarı leblebi (1 küçük avuç), 1 mandalina', 260,
      '1 büyük bardak ayran, 60 g sarı leblebi, 1 mandalina', 365),
    meal('Ara öğün', 'Portakal, ceviz, peynir',
      '1 portakal, 3 ceviz, 30 g beyaz peynir', 230,
      '1 portakal, 4 ceviz, 50 g beyaz peynir, 1 dilim tam buğday ekmeği', 380),
    meal('Ara öğün', 'Kefir, kuru kayısı, fındık',
      '1 su bardağı kefir, 3 kuru kayısı, 10 fındık', 250,
      '1,5 su bardağı kefir, 5 kuru kayısı, 15 fındık', 385),
    meal('Ara öğün', 'Yumurta, yoğurt, elma',
      '1 haşlanmış yumurta, 150 g yoğurt, 1 elma', 250,
      '2 haşlanmış yumurta, 200 g yoğurt, 1 elma, 5 badem', 390),
    meal('Ara öğün', 'Cacık ve peynirli ekmek',
      '1 kase cacık, 1 ince dilim tam buğday ekmeği, 30 g beyaz peynir', 255,
      '1 büyük kase cacık, 2 dilim tam buğday ekmeği, 30 g beyaz peynir', 390),
  ];

  var aksamlar = [
    meal('Akşam yemeği', 'Izgara tavuk göğsü, bulgur pilavı, çoban salata',
      '150 g ızgara tavuk göğsü, 7 yemek kaşığı bulgur pilavı, bol çoban salata (2 tatlı kaşığı zeytinyağı), 150 g yoğurt', 690,
      '250 g ızgara tavuk göğsü, 10 yemek kaşığı bulgur pilavı, bol çoban salata (2 tatlı kaşığı zeytinyağı), 200 g yoğurt', 980),
    meal('Akşam yemeği', 'Kuru fasulye, pirinç pilavı, cacık',
      '2 kepçe kuru fasulye (az yağlı), 4 yemek kaşığı pirinç pilavı, 1 kase cacık, turşu ya da yeşillik, 1 ince dilim ekmek', 690,
      '3 kepçe kuru fasulye (az yağlı), 6 yemek kaşığı pirinç pilavı, 1 büyük kase cacık, turşu ya da yeşillik, 1 dilim ekmek', 1000),
    meal('Akşam yemeği', 'Izgara köfte, közlenmiş biber, bulgur pilavı',
      '5 orta boy ızgara köfte (yağsız kıymadan), közlenmiş biber ve domates, 5 yemek kaşığı bulgur pilavı, mevsim salata, 100 g yoğurt', 715,
      '8 orta boy ızgara köfte (yağsız kıymadan), közlenmiş biber ve domates, 6 yemek kaşığı bulgur pilavı, mevsim salata, 150 g yoğurt', 1000),
    meal('Akşam yemeği', 'Kıymalı ıspanak, yoğurt, mercimek çorbası',
      '2 kepçe kıymalı ıspanak, 150 g yoğurt, 1 kase mercimek çorbası, 2 ince dilim tam buğday ekmeği', 690,
      '3 kepçe kıymalı ıspanak, 200 g yoğurt, 1 büyük kase mercimek çorbası, 3 dilim tam buğday ekmeği', 1000),
    meal('Akşam yemeği', 'Fırında balık, roka salatası, haşlanmış patates',
      '200 g fırında hamsi ya da 1 orta boy levrek/çipura, bol roka-marul salata (limon, 2 tatlı kaşığı zeytinyağı), 2 orta boy haşlanmış patates, 1 ince dilim ekmek', 710,
      '300 g fırında hamsi ya da 1 büyük levrek/çipura, bol roka-marul salata (limon, 2 tatlı kaşığı zeytinyağı), 3 orta boy haşlanmış patates, 1 dilim ekmek', 960),
    meal('Akşam yemeği', 'Etli nohut, bulgur pilavı, ayran',
      '2 kepçe etli nohut, 5 yemek kaşığı bulgur pilavı, mevsim salata, 1 bardak ayran', 675,
      '3 kepçe etli nohut, 7 yemek kaşığı bulgur pilavı, mevsim salata, 1 büyük bardak ayran', 955),
    meal('Akşam yemeği', 'Tavuk sote, pirinç pilavı, yoğurt',
      '2 kepçe tavuk sote (biberli, domatesli, mantarlı), 5 yemek kaşığı pirinç pilavı, mevsim salata, 100 g yoğurt', 680,
      '3 kepçe tavuk sote (biberli, domatesli, mantarlı), 7 yemek kaşığı pirinç pilavı, mevsim salata, 150 g yoğurt', 965),
    meal('Akşam yemeği', 'Etli biber dolması, yoğurt, salata',
      '4 etli biber dolması, 200 g yoğurt, mevsim salata, 1 ince dilim ekmek', 720,
      '6 etli biber dolması, 250 g yoğurt, mevsim salata, 1 dilim ekmek', 970),
    meal('Akşam yemeği', 'Yeşil mercimek yemeği, yoğurt, salata',
      '2 kepçe yeşil mercimek yemeği, 200 g yoğurt, mevsim salata, 2 ince dilim tam buğday ekmeği', 695,
      '3 kepçe yeşil mercimek yemeği, 250 g yoğurt, mevsim salata, 3 dilim tam buğday ekmeği', 970),
    meal('Akşam yemeği', 'Fırında tavuk but ve sebze, salata',
      '1 büyük derisiz tavuk but (ya da 3 baget), 1,5 kase fırın sebze (patates, havuç, kabak, biber), mevsim salata, 150 g yoğurt', 695,
      '2 büyük derisiz tavuk but (ya da 5 baget), 2 kase fırın sebze (patates, havuç, kabak, biber), mevsim salata, 150 g yoğurt', 1000),
    meal('Akşam yemeği', 'Fırında karnıyarık, bulgur pilavı, cacık',
      '1 büyük karnıyarık (patlıcan kızartılmadan, fırında), 5 yemek kaşığı bulgur pilavı, 1 kase cacık, mevsim salata', 700,
      '2 büyük karnıyarık (patlıcan kızartılmadan, fırında), 6 yemek kaşığı bulgur pilavı, 1 büyük kase cacık', 970),
    meal('Akşam yemeği', 'Mercimek çorbası ve ton balıklı salata',
      '1 kase mercimek çorbası; salata: 1 kutu ton balığı (yağı süzülmüş), 1 haşlanmış yumurta, marul, domates, salatalık, limon, 2 tatlı kaşığı zeytinyağı; 2 ince dilim ekmek', 660,
      '1 büyük kase mercimek çorbası; salata: 2 kutu ton balığı (yağı süzülmüş), 2 haşlanmış yumurta, marul, domates, salatalık, limon, 2 tatlı kaşığı zeytinyağı; 3 dilim ekmek', 1000),
    meal('Akşam yemeği', 'Tavuk şiş, bulgur pilavı, sumaklı soğan salatası',
      '150 g tavuk şiş, 7 yemek kaşığı bulgur pilavı, sumaklı soğan salatası ve közlenmiş biber, 150 g yoğurt, yarım lavaş ya da 1 dilim ekmek', 720,
      '250 g tavuk şiş, 9 yemek kaşığı bulgur pilavı, sumaklı soğan salatası ve közlenmiş biber, 200 g yoğurt, yarım lavaş ya da 1 dilim ekmek', 980),
    meal('Akşam yemeği', 'Kıymalı bezelye, pirinç pilavı, yoğurt',
      '2 kepçe kıymalı bezelye yemeği, 5 yemek kaşığı pirinç pilavı, 150 g yoğurt, mevsim salata', 695,
      '3 kepçe kıymalı bezelye yemeği, 7 yemek kaşığı pirinç pilavı, 200 g yoğurt, mevsim salata', 975),
  ];

  var geceAtistirmasi = {
    name: 'Gece atıştırması',
    dish: 'Canın çekerse bunlardan biri',
    only: 'furkan',
    optional: true,
    kcal: 125,
    detail: '150 g yoğurt + tarçın · 1 bardak ayran ya da kefir · salatalık ve havuç çubukları · 1 elma ya da 2 mandalina · 1 haşlanmış yumurta · 2 su bardağı yağsız patlamış mısır · şekersiz bitki çayı. Yemezsen daha iyi',
  };

  var diyetDongusu = [];
  for (var i = 0; i < 14; i++) {
    diyetDongusu.push([kahvaltilar[i % 7], araOgunler[i % 7], aksamlar[i], geceAtistirmasi]);
  }

  // ================= HAFTALIK ALIŞVERİŞ (iki kişilik) =================
  // Kahvaltı ve ara öğünler her hafta aynıdır; akşam yemekleri haftaya göre değişir.
  function it(name, qty) { return { name: name, qty: qty }; }

  var kuruyemis = {
    title: 'Kuruyemiş ve kahvaltılık',
    items: [
      it('Ceviz içi', '150 g'),
      it('Çiğ badem', '75 g'),
      it('Fındık', '50 g'),
      it('Sarı leblebi', '100 g'),
      it('Kuru kayısı', '8–10 adet'),
      it('Zeytin', '250 g'),
      it('Yulaf ezmesi', '200 g'),
    ],
  };
  var meyve = {
    title: 'Meyve',
    items: [it('Elma', '6 adet'), it('Muz', '4 adet'), it('Mandalina', '1 kg'), it('Portakal', '2 adet')],
  };
  var evdeYoksa = {
    title: 'Evde yoksa',
    items: [
      it('Zeytinyağı', '1 şişe'),
      it('Tereyağı', '1 küçük paket'),
      it('Bal', '1 küçük kavanoz'),
      it('Domates ve biber salçası', ''),
      it('Pul biber, sumak, kuru nane, tarçın, karabiber', ''),
      it('Patlatmalık mısır ve bitki çayı', 'gece atıştırması için'),
    ],
  };

  var hafta1 = {
    title: '1. hafta',
    menu: 'Izgara tavuk · Kuru fasulye · Izgara köfte · Kıymalı ıspanak · Fırında balık · Etli nohut · Tavuk sote',
    groups: [
      {
        title: 'Et, tavuk, balık',
        items: [
          it('Tavuk göğsü', '1,2 kg'),
          it('Yağsız dana kıyma', '900 g'),
          it('Dana kuşbaşı', '300 g'),
          it('Hamsi (ya da 2 büyük levrek/çipura)', '1 kg'),
        ],
      },
      {
        title: 'Süt ürünleri ve yumurta',
        items: [
          it('Yumurta', '40 adet'),
          it('Yoğurt', '3,5 kg'),
          it('Beyaz peynir', '500 g'),
          it('Kaşar', '250 g'),
          it('Süt', '1 L'),
          it('Kefir', '500 ml'),
          it('Ayran (ya da yoğurttan yapın)', '2 L'),
        ],
      },
      {
        title: 'Sebze ve yeşillik',
        items: [
          it('Domates', '3 kg'),
          it('Salatalık', '2 kg'),
          it('Yeşil biber (sivri ya da çarliston)', '750 g'),
          it('Kapya biber', '4 adet'),
          it('Ispanak', '1 kg'),
          it('Mantar', '250 g'),
          it('Patates', '1 kg'),
          it('Havuç', '500 g'),
          it('Kuru soğan', '1,5 kg'),
          it('Sarımsak', '1 baş'),
          it('Limon', '6 adet'),
          it('Maydanoz', '2 demet'),
          it('Roka', '2 demet'),
          it('Marul', '1 adet'),
        ],
      },
      {
        title: 'Bakliyat, tahıl, ekmek',
        items: [
          it('Dilimli tam buğday ekmeği', '3 paket (≈ 45 dilim)'),
          it('Pilavlık bulgur', '500 g'),
          it('Pirinç', '300 g'),
          it('Kuru fasulye', '250 g'),
          it('Nohut', '250 g'),
          it('Kırmızı mercimek', '150 g'),
          it('Turşu', '1 küçük kavanoz'),
        ],
      },
      kuruyemis,
      meyve,
      evdeYoksa,
    ],
  };

  var hafta2 = {
    title: '2. hafta',
    menu: 'Biber dolması · Yeşil mercimek · Fırında tavuk but · Karnıyarık · Ton balıklı salata · Tavuk şiş · Kıymalı bezelye',
    groups: [
      {
        title: 'Et, tavuk, balık',
        items: [
          it('Tavuk göğsü', '600 g'),
          it('Tavuk but (3 büyük but ya da 8 baget)', '1 kg'),
          it('Yağsız dana kıyma', '1 kg'),
          it('Ton balığı', '3 kutu'),
        ],
      },
      {
        title: 'Süt ürünleri ve yumurta',
        items: [
          it('Yumurta', '40 adet'),
          it('Yoğurt', '4 kg'),
          it('Beyaz peynir', '500 g'),
          it('Kaşar', '250 g'),
          it('Süt', '1 L'),
          it('Kefir', '500 ml'),
          it('Ayran (ya da yoğurttan yapın)', '1,5 L'),
        ],
      },
      {
        title: 'Sebze ve yeşillik',
        items: [
          it('Domates', '3 kg'),
          it('Salatalık', '2 kg'),
          it('Dolmalık biber', '10 adet'),
          it('Yeşil biber (sivri ya da çarliston)', '500 g'),
          it('Kapya biber', '4 adet'),
          it('Patlıcan', '3 büyük'),
          it('Kabak', '2 adet'),
          it('Patates', '1 kg'),
          it('Havuç', '750 g'),
          it('Kuru soğan', '1,5 kg'),
          it('Sarımsak', '1 baş'),
          it('Limon', '5 adet'),
          it('Maydanoz', '2 demet'),
          it('Marul', '2 adet'),
        ],
      },
      {
        title: 'Bakliyat, tahıl, ekmek',
        items: [
          it('Dilimli tam buğday ekmeği', '3 paket (≈ 50 dilim)'),
          it('Pilavlık bulgur', '300 g'),
          it('Pirinç', '300 g'),
          it('Yeşil mercimek', '300 g'),
          it('Kırmızı mercimek', '150 g'),
          it('Bezelye (dondurulmuş ya da konserve)', '500 g'),
          it('Lavaş', '1 paket'),
        ],
      },
      kuruyemis,
      meyve,
      evdeYoksa,
    ],
  };

  window.APP_DATA = {
    profiles: {
      irem: {
        name: 'İrem',
        startKg: 66,
        target: { kg: 57, label: '57 kg' },
        workout: [
          { from: BASLANGIC, cycle: [iremA, null, iremB, null, iremC, null] },
        ],
      },
      furkan: {
        name: 'Furkan',
        startKg: 90,
        target: { kg: 80, label: '75–80 kg' },
        workout: [
          { from: BASLANGIC, week: furkanHafta },
        ],
      },
    },

    diet: [
      { from: BASLANGIC, cycle: diyetDongusu },
    ],

    dietNote: {
      irem: 'Günlük yaklaşık 1450 kcal · kahvaltı 11.00–13.00, ara öğün 15.00–16.00, akşam en geç 18.30 · günde 2–2,5 litre su · çay ve kahve şekersiz',
      furkan: 'Günlük yaklaşık 2100–2250 kcal · kahvaltı 11.00–13.00, ara öğün 15.00–16.00, akşam en geç 18.30 · günde 3 litre su · çay ve kahve şekersiz',
    },

    shopping: { from: BASLANGIC, weeks: [hafta1, hafta2] },
  };
})();
