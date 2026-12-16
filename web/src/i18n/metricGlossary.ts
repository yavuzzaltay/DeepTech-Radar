import type { Locale } from "@/i18n/types";

export interface GlossaryEntry {
  title: string;
  whatItMeasures: string;
  howItsCalculated: string;
  howToInterpret: string;
}

export interface MetricGlossary {
  similarity: GlossaryEntry;
  momentum: GlossaryEntry;
  compositeScore: GlossaryEntry;
  grantSignal: GlossaryEntry;
  technicalSignal: GlossaryEntry;
  teamDepth: GlossaryEntry;
  stageFit: GlossaryEntry;
  portfolioStatus: GlossaryEntry & {
    OVERLAP_RISK: GlossaryEntry;
    SYNERGY: GlossaryEntry;
    CLEAR: GlossaryEntry;
  };
  priorityQuadrants: {
    FAST_TRACK: GlossaryEntry;
    WATCHLIST: GlossaryEntry;
    OUTLIER: GlossaryEntry;
    PASS: GlossaryEntry;
  };
  marketMapAxes: {
    umapX: GlossaryEntry;
    umapY: GlossaryEntry;
    clusterDensity: GlossaryEntry;
  };
  whiteSpaceGap: GlossaryEntry;
  localizationFit: GlossaryEntry;
  constraintFit: GlossaryEntry;
  founderFit: GlossaryEntry;
  mvpWeeks: GlossaryEntry;
  salesFriction: GlossaryEntry;
  whyGapExists: GlossaryEntry;
  company: GlossaryEntry;
  country: GlossaryEntry;
  vertical: GlossaryEntry;
  triage: GlossaryEntry;
  openRecord: GlossaryEntry;
}

export type MetricKey =
  | "similarity"
  | "momentum"
  | "compositeScore"
  | "grantSignal"
  | "technicalSignal"
  | "teamDepth"
  | "stageFit"
  | "portfolioStatus"
  | "portfolioStatus.OVERLAP_RISK"
  | "portfolioStatus.SYNERGY"
  | "portfolioStatus.CLEAR"
  | "priorityQuadrants.FAST_TRACK"
  | "priorityQuadrants.WATCHLIST"
  | "priorityQuadrants.OUTLIER"
  | "priorityQuadrants.PASS"
  | "marketMapAxes.umapX"
  | "marketMapAxes.umapY"
  | "marketMapAxes.clusterDensity"
  | "whiteSpaceGap"
  | "localizationFit"
  | "constraintFit"
  | "founderFit"
  | "mvpWeeks"
  | "salesFriction"
  | "whyGapExists"
  | "company"
  | "country"
  | "vertical"
  | "triage"
  | "openRecord";

const entry = (title: string, whatItMeasures: string, howItsCalculated: string, howToInterpret: string): GlossaryEntry => ({
  title,
  whatItMeasures,
  howItsCalculated,
  howToInterpret,
});

const tr: MetricGlossary = {
  similarity: entry(
    "Benzerlik",
    "Adayın ürün metninin seçili referans şirkete ne kadar benzediğini ölçer.",
    "İki şirketin 384 boyutlu gömme vektörünün kosinüsü, 0 ile 1 arasına sıkıştırılır ve 100 ile çarpılır. Çapasız modda bu ağırlık 0 olur.",
    "Yüksek değer aynı işe yakın bir üründür. Düşük değer farklı bir tezdir. Çapasız modda hücre N/A gösterir.",
  ),
  momentum: entry(
    "İvme (Momentum)",
    "Kamuya açık teknik hareketin ne kadar taze ve güçlü olduğunu ölçer.",
    "GitHub yıldızı ve son push, hibe izi, teknik sözlük derinliği, ekip boyutu, işe alım ve aşama 0,12–0,96 bandına sıkıştırılır.",
    "Yüksek ivme ürün hareket ediyor demektir. Düşük ivme kamuya açık artefaktı zayıf bir kayıttır.",
  ),
  compositeScore: entry(
    "Bileşik skor",
    "Seçili ağırlıklarla adayın tek bakışta yatırım sırasını verir.",
    "Her faktörün ham değeri kendi ağırlığıyla çarpılır, 100 ile ölçeklenir ve toplanır. Ağırlıklar 100'e normalize edilir.",
    "Yüksek skor listedeki diğer adaylara göre öndedir. Ağırlık değişince sıra değişir. Tek başına bir yatırım kararı değildir.",
  ),
  grantSignal: entry(
    "Hibe sinyali",
    "Sayfada veya kaynak metninde doğrulanmış kamu destek programı izini ölçer.",
    "TÜBİTAK, Horizon Europe, EIC, KOSGEB ve benzeri ifadeler sayılır ve 0–1 hibe çekişine çevrilir.",
    "Yüksek değer bir program adı görülmüştür. Bu bir uygunluk kararı değildir.",
  ),
  technicalSignal: entry(
    "Teknik sinyal",
    "Ürünün kamuya açık teknik olgunluğunu ölçer.",
    "GitHub varsa skorun %36'sıdır. Kamuya açık doküman 0,22, fiyat veya deneme 0,08, kavram derinliği en fazla 0,18, uyum veya patent rozeti en fazla 0,16 ekler. Çapasız modda matrisin yatay ekseni hibe çekişi ile bu teknik olgunluğun ortalamasıdır.",
    "Yüksek değer incelenecek artefakt vardır. Düşük değer iddia yalnızca pazarlama metnindedir.",
  ),
  teamDepth: entry(
    "Ekip derinliği",
    "Kamuya açık metinden çıkan ekip ve teknik derinlik izini ölçer.",
    "Teknik sözcük yoğunluğu, 2–30 kişi ekip aralığı ve GitHub bileşeni 0–1 skora toplanır. Kişi adı saklanmaz.",
    "Yüksek değer küçük bir ürün ekibine benzer. Bu bir özgeçmiş puanı değildir.",
  ),
  stageFit: entry(
    "Aşama uyumu",
    "Şirketin açıklanan veya tahmin edilen aşamasının erken DeepTech tezine uyumunu ölçer.",
    "Erken, Seed ve Pre-Seed 0,92; büyüme ve Series A/B 0,35; geç aşama 0,15 puan alır. Aşama belirtilmemişse baz değer 0,55; ekip 20 kişi ve altındayken hibe izi varsa tahmini erken aşama 0,72 olur.",
    "Yüksek değer erken aşama tezine uygundur. Düşük değer ölçeklenmiş veya geç aşama kayıttır.",
  ),
  portfolioStatus: {
    ...entry(
      "Portföy durumu",
      "Adayın mevcut METU70 ve eklediğiniz özel portföy şirketlerine göre çakışma, sinerji veya yeni tez durumunu ölçer.",
      "Benzerlik 0,80 ve üzeri çakışma riski; 0,40–0,80 arası ve aynı dikey teknoloji/müşteri sinerjisi; aksi halde yeni tez genişlemesidir.",
      "Rozet rengi kararı özetler; en yakın portföy şirketi adı ve benzerlik yüzdesi kanıt olarak gösterilir.",
    ),
    OVERLAP_RISK: entry(
      "Çakışma riski",
      "Aday, bir METU70 şirketiyle doğrudan ürün çakışması taşıyor olabilir.",
      "En yakın portföy benzerliği 0,80 veya üzerindedir.",
      "Önce ayrışan özelliği sorun. Yüksek benzerlik tek başına eleme değildir.",
    ),
    SYNERGY: entry(
      "Sinerji",
      "Aynı dikeyde tamamlayıcı bir katman olabilir.",
      "Benzerlik 0,40 ile 0,80 arasındadır ve dikey aynıdır.",
      "Müşteri veya teknoloji iş birliği adayıdır. Birebir rakip saymayın.",
    ),
    CLEAR: entry(
      "Yeni tez",
      "Mevcut METU70 portföyünden belirgin şekilde ayrı bir alandır.",
      "Benzerlik 0,40 altındadır veya dikey farklıdır.",
      "Portföy çakışması gerekçesiyle eleme yapmayın. Tez genişlemesi olarak okuyun.",
    ),
  },
  priorityQuadrants: {
    FAST_TRACK: entry(
      "Öncelikli",
      "Hem referansa yakın hem de kamuya açık hareketi güçlü aday.",
      "Benzerlik eşiğin üstünde ve ivme eşiğin üstündedir. Çapasız modda yatay eksen teknik ve hibe hazırlığıdır.",
      "İlk aramaya alın. Yine de kanıt bağlantılarını açın.",
    ),
    WATCHLIST: entry(
      "İzleme",
      "Referansa yakın ama hareketi henüz zayıf aday.",
      "Benzerlik eşiğin üstünde, ivme eşiğin altındadır.",
      "Artefakt veya pilot kanıtı isteyin. Sırayı yükseltmek için acele etmeyin.",
    ),
    OUTLIER: entry(
      "Aykırı fırsat",
      "Referanstan uzak ama kamuya açık hareketi güçlü aday.",
      "Benzerlik eşiğin altında, ivme eşiğin üstündedir.",
      "Tez dışı olabilir. Hareket gerçekse ayrı bir tez olarak bakın.",
    ),
    PASS: entry(
      "Ele",
      "Ne yakın ne de hareketli görünen aday.",
      "Benzerlik ve ivme ikisi de eşiğin altındadır.",
      "Varsayılan sıra düşüktür. Ağırlık veya eşik değişince geri gelebilir.",
    ),
  },
  marketMapAxes: {
    umapX: entry(
      "Harita yatay konumu",
      "Şirketleri ürün metnine göre komşulukta dizer. Bir skor değildir.",
      "Çok dilli gömme vektörü UMAP ile iki boyuta indirilir ve 0–100 ölçeğine çekilir.",
      "Sağ veya sol daha iyi demek değildir. Yakın noktalar benzer ürün metnine sahiptir.",
    ),
    umapY: entry(
      "Harita dikey konumu",
      "Yatay eksenle aynı komşuluk haritasının ikinci boyutudur.",
      "Aynı UMAP izdüşümünün ikinci bileşenidir. Eksen yönünün sabit bir anlamı yoktur.",
      "Yukarı daha yüksek ivme demek değildir. İvme öncelik matrisindedir.",
    ),
    clusterDensity: entry(
      "Küme yoğunluğu",
      "Bir alt alanda YC, AB ve TR şirketlerinin sayısını karşılaştırır.",
      "KMeans kümesindeki rol sayılarıdır. Boşluk oranı (YC+AB−TR) / toplam şeklinde yazılır.",
      "YC ve AB yüksek, TR sıfırsa yerel karşılık boş olabilir. Tek başına pazar büyüklüğü değildir.",
    ),
  },
  whiteSpaceGap: entry(
    "Bölgesel boşluk",
    "YC referans ürününe Türkiye ve Avrupa'daki en yakın gerçek yerel rakibin semantik olarak ne kadar uzak olduğunu ölçer.",
    "Boşluk = %100 - en yakın TR/AB adayının kosinüs benzerliği (%0-%100 aralığında). Örneğin en yakın yerel rakip %60 benziyorsa boşluk %40'tır.",
    "%50 üzeri boşluk yerel pazarda birebir karşılığın zayıf olduğunu, %25 altı boşluk ise yakın yerel rakiplerin bulunduğunu gösterir. Tek başına pazar büyüklüğü vaadi değildir.",
  ),
  localizationFit: entry(
    "Yerelleştirme uyumu",
    "Bir YC iş modelinin Türkiye/AB regülasyonu, yazılım önceliği ve ticari satış döngüsüyle ne kadar düşük sürtünmeyle yerelleştirilebileceğini ölçer.",
    "Problem tanımı özgüllüğü tabanına yazılım öncelikli yığın (+0,14) ve dikey katsayısı (+0,00..+0,06) eklenir; yüksek sermayeli donanım (-0,20) ve ağır kamu/B2G satış döngüsü (-0,08) düşülerek 0,08–0,97 arası ham skor üretilir. Kısıt uyumuna x 30 (en fazla 30 puan) olarak katılır.",
    "Yüksek skor (20+/30 puan) hızlı yazılım pilotuyla yerelleştirilebilir modeli, düşük skor ise donanım sermayesi veya ağır ihale engeli taşıyan modeli gösterir.",
  ),
  constraintFit: entry(
    "Kısıt uyumu",
    "Herhangi bir kişisel teknik yetkinlik seçilmeden önce, YC fikrinin bölgesel boşluk, yerelleştirme kolaylığı ve seçtiğiniz bütçe/süre/satış kısıtlarıyla toplam uyumunu 0–100 ölçeğinde puanlar.",
    "5 bileşen toplanır: Bölgesel boşluk x 50 (maks 50) + Yerelleştirme uyumu x 30 (maks 30) + Sermaye/hibe uyumu (0–12) + Pazar stratejisi hizası (0–8) + MVP takvim payı (0–8). Ham toplam 100'ü aşarsa tüm kalemler orantılı olarak 100 tavanına ölçeklenir.",
    "70+ puan hem yerel rakibi zayıf hem de bütçe ve MVP sürenizle rahat kurulan fırsattır. Kısıtları aşan fikirler (ör. maksimum MVP haftasını geçenler) listeden tamamen elenir.",
  ),
  founderFit: entry(
    "Kurucu ve kısıt uyumu",
    "Kısıt uyumu puanına, sol panelden seçtiğiniz teknik yetkinlik çiplerinin ürün dikeyi veya yazılım/donanım yığınıyla örtüşmesini ekler.",
    "Kısıt uyumu kalemlerine (50 boşluk + 30 yerelleştirme + 12 sermaye + 8 pazar + 8 süre), seçili yetkinliklerden en az biri ürünle eşleşirse +18 ham puan eklenir; toplam 100'ü aşarsa tüm kalemler orantılı olarak 100 tavanına normalize edilir.",
    "Yüksek puan hem pazar boşluğu ve bütçe kısıtlarına uyan hem de kurucu ekibin teknik kaslarıyla doğrudan örtüşen girişim fikridir.",
  ),
  mvpWeeks: entry(
    "MVP süresi",
    "İlk dar kapsamın tahmini hafta bandını gösterir.",
    "Yazılım aracı 4–8, platform 8–14, donanım veya saha işi 16–24 hafta. Metindeki ürün tipi bandı seçer.",
    "Kısa band yazılım pilotudur. Uzun band donanım veya saha işidir. Takvim sözü değildir.",
  ),
  salesFriction: entry(
    "Satış sürtünmesi",
    "İlk satışın ne kadar ağır bir alıcıya gittiğini sınıflar.",
    "Ürün metnindeki kamu, kurumsal veya self-servis izlerine göre Düşük temas, Orta ölçek veya Kurumsal / B2G atanır.",
    "Kurumsal / B2G daha uzun sürer. Düşük temas daha kısa bir pilot demektir.",
  ),
  whyGapExists: entry(
    "Neden boş",
    "Yerel boşluğun hangi yapısal nedene bağlandığını söyler.",
    "Dört etiket: keşfedilmemiş fırsat, ağır kamu döngüsü, veri/entegrasyon engeli, yüksek sermayeli donanım. Metin sinyallerinden seçilir.",
    "Etiket bir pazar araştırması kararı değildir. İlk aramada o engeli sorun.",
  ),
  company: entry(
    "Şirket",
    "Kamuya açık kaydın kısa adıdır.",
    "Hukuki unvan varsa ayrıca saklanır. Tabloda görünen ad normalize edilmiş kısa addır.",
    "Ada tıklayınca kayıt açılır. Dış bağlantı şirketin kendi sitesidir.",
  ),
  country: entry(
    "Ülke",
    "Şirketin kamuya açık konumundan çıkarılan ülkedir.",
    "Kaynak metindeki ülke veya şehir ifadesi sabit bir ülke adına çevrilir.",
    "Filtre TR veya AB ise liste bu alana göre daralır.",
  ),
  vertical: entry(
    "Dikey",
    "Ürünün dört tez alanından hangisine girdiğini söyler.",
    "Siber güvenlik, savunma, enerji ve endüstriyel yapay zekâ sözlükleri puanlanır. Finans ve tüketici metni elenir.",
    "Yanlış dikey, yanlış komşu demektir. Şüphede kaynak cümleyi açın.",
  ),
  triage: entry(
    "Ön eleme durumu",
    "Adayın analist iş akışındaki yerini gösterir.",
    "Durum INBOX, SHORTLIST, FIRST_CALL, IC_MEMO veya PASSED olur. PASSED bir neden etiketi taşıyabilir. Değer yalnızca bu tarayıcıda durur.",
    "Elenenleri gizle açıkken PASSED satırı listeden çıkar. SHORTLIST yer imiyle aynı kaydı tutar.",
  ),
  openRecord: entry(
    "Kaydı aç",
    "Satırdaki inceleme, kısa liste ve dosya eylemleridir.",
    "Dosyayı aç üçüncü çalışma alanına geçer. Kısa liste işaretlenmiş kayıtları biriktirir.",
    "Eylem bir skor değildir. Kanıtı okumak için dosyayı açın.",
  ),
};

const en: MetricGlossary = {
  similarity: entry(
    "Similarity",
    "How close the candidate's public product text is to the selected reference company.",
    "Cosine of the two 384-d embeddings, clamped to 0-1, then shown as a percent. In no-anchor mode this weight is 0.",
    "High means a nearby product. Low means a different thesis. No-anchor mode shows N/A in this cell.",
  ),
  momentum: entry(
    "Momentum",
    "How much fresh public technical motion the company shows.",
    "GitHub stars and last push, grant trace, technical lexicon, team size, hiring, and stage are compressed into 0.12-0.96.",
    "High means the public record is moving. Low means the claim has little public artifact.",
  ),
  compositeScore: entry(
    "Composite score",
    "One rank for the candidate under the weights you set.",
    "Each raw factor times its weight, times 100, then summed. Weights are normalized to 100.",
    "A higher score ranks above the other visible rows. Changing a weight changes the order. It is not an investment decision.",
  ),
  grantSignal: entry(
    "Grant signal",
    "Whether the public page names a real support program.",
    "Mentions of public programs are counted into a 0-1 grant score.",
    "High means a program name was seen. It is not an eligibility decision.",
  ),
  technicalSignal: entry(
    "Technical signal",
    "How much public technical maturity is visible.",
    "GitHub, when present, is 36% of the score. Public docs add 0.22, pricing or trial 0.08, concept depth up to 0.18, and compliance or patent badges up to 0.16. With no anchor, the matrix X axis is the average of grant traction and this technical maturity score.",
    "High means there is an artifact to inspect. Low means the claim is mostly marketing text.",
  ),
  teamDepth: entry(
    "Team depth",
    "A public-text trace of team and technical depth. Personal names are not stored.",
    "Technical token density, a team size of 2-30, and the GitHub component sum to 0-1.",
    "High resembles a small product team. It is not a resume score.",
  ),
  stageFit: entry(
    "Stage fit",
    "How well the stated or inferred stage matches an early DeepTech thesis.",
    "Early, Seed, and Pre-Seed score 0.92. Growth and Series A/B score 0.35. Public or late stage scores 0.15. Unlisted stage defaults to 0.55, rising to 0.72 when team size is 20 or below with a verified grant trace.",
    "High means an early record aligned with Seed/Pre-Seed. Low means the stage has moved past the thesis.",
  ),
  portfolioStatus: {
    ...entry(
      "Portfolio status",
      "How the candidate sits against METU70 holdings and any custom portfolio entries you added.",
      "Similarity at or above 0.80 is overlap risk. 0.40-0.80 in the same vertical is synergy. Otherwise it is a new thesis expansion.",
      "The badge summarizes the verdict; the nearest portfolio name and percent are the evidence.",
    ),
    OVERLAP_RISK: entry(
      "Overlap risk",
      "The candidate may be a direct product overlap with a METU70 company.",
      "Nearest portfolio similarity is 0.80 or higher.",
      "Ask which feature diverges before treating it as a pass.",
    ),
    SYNERGY: entry(
      "Synergy",
      "Same vertical, possibly a complementary layer.",
      "Similarity is from 0.40 up to 0.80 and the vertical matches.",
      "Read it as a partner or stack neighbor, not an automatic duplicate.",
    ),
    CLEAR: entry(
      "New thesis",
      "Meaningfully apart from the current METU70 portfolio.",
      "Similarity is below 0.40, or the vertical differs.",
      "Do not reject it for portfolio clash. Read it as thesis expansion.",
    ),
  },
  priorityQuadrants: {
    FAST_TRACK: entry(
      "Fast track",
      "Close to the reference and publicly active.",
      "Similarity and momentum are both at or above their thresholds. With no anchor, the horizontal axis is technical and grant readiness.",
      "Put it on the first-call list, then open the evidence links.",
    ),
    WATCHLIST: entry(
      "Watchlist",
      "Close to the reference, but public motion is still weak.",
      "Similarity is at or above the threshold and momentum is below it.",
      "Ask for an artifact or a pilot before moving it up.",
    ),
    OUTLIER: entry(
      "Outlier",
      "Far from the reference, but publicly active.",
      "Similarity is below the threshold and momentum is at or above it.",
      "It may be off thesis. If the motion is real, read it as a separate thesis.",
    ),
    PASS: entry(
      "Pass",
      "Neither close nor visibly moving.",
      "Both similarity and momentum are below their thresholds.",
      "It stays low in the default order. A weight or threshold change can bring it back.",
    ),
  },
  marketMapAxes: {
    umapX: entry(
      "Map horizontal position",
      "Places companies by product-text neighborhood. It is not a score.",
      "A multilingual embedding is reduced with UMAP to two dimensions and scaled to 0-100.",
      "Left and right do not mean better or worse. Nearby dots have similar public product text.",
    ),
    umapY: entry(
      "Map vertical position",
      "The second axis of the same neighborhood map.",
      "It is the second UMAP component. The direction has no fixed meaning.",
      "Up does not mean higher momentum. Momentum lives on the priority matrix.",
    ),
    clusterDensity: entry(
      "Cluster density",
      "Compares how many YC, EU, and TR companies sit in one sub-sector.",
      "Role counts inside a K-means cluster. Gap ratio is (YC + EU - TR) / total.",
      "High YC and EU with zero TR can mean no local counterpart. It is not a market-size figure.",
    ),
  },
  whiteSpaceGap: entry(
    "Regional gap",
    "How semantically distant the nearest real TR/EU rival is from the YC reference product.",
    "Gap = 100% - nearest TR/EU cosine similarity (clamped to 0%-100%). For example, if the closest local rival is 60% similar, the regional gap is 40%.",
    "Above 50% signals weak direct local competition; below 25% signals close existing rivals. It is a product-text distance, not a market-size guarantee.",
  ),
  localizationFit: entry(
    "Localization fit",
    "How smoothly a YC business model can be localized in TR/EU given stack capital intensity and buyer sales cycle.",
    "Starts from problem specificity, adds software-first stack (+0.14) and vertical baseline (+0.00 to +0.06), and subtracts high-CapEx hardware (-0.20) and heavy public/B2G sales friction (-0.08) into a 0.08-0.97 score. Contributes x 30 (up to 30 points) to Constraint fit.",
    "High values (20+/30 points) indicate fast software-led localization; low values flag hardware CapEx or heavy public tender friction.",
  ),
  constraintFit: entry(
    "Constraint fit",
    "Scores 0-100 on how well a YC opportunity fits regional white-space, localization ease, and your selected capital, timeline, and sales-friction constraints before any skill chip is selected.",
    "Sums 5 components: Regional gap x 50 (max 50) + Localization fit x 30 (max 30) + Capital mode fit (0-12) + Go-to-market alignment (0-8) + MVP timeline slack (0-8). When the raw sum exceeds 100, all components scale proportionally to a 100 ceiling.",
    "70+ indicates wide local white-space that fits your budget and timeline. Ideas violating hard filters (such as exceeding max MVP weeks) are filtered out.",
  ),
  founderFit: entry(
    "Founder and constraint fit",
    "Extends Constraint fit by adding overlap between your selected technical skill chips and the startup's vertical or delivery stack.",
    "Adds +18 raw points to the 5 constraint components when at least one selected skill matches the vertical or software/hardware stack (0 if no match), proportionally scaled to 100 when raw sum exceeds 100.",
    "High values match both market white-space constraints and the founding team's technical strengths. Shown only when at least one skill chip is active.",
  ),
  mvpWeeks: entry(
    "MVP weeks",
    "The estimated week band for a narrow first version.",
    "Software tools are 4-8 weeks, platforms 8-14, hardware or field work 16-24. Product type in the text picks the band.",
    "A short band is a software pilot. A long band is hardware or field work. It is not a delivery promise.",
  ),
  salesFriction: entry(
    "Sales friction",
    "How heavy the first buyer is.",
    "Public-sector, enterprise, or self-serve traces map to low-touch, mid-market, or enterprise / B2G.",
    "Enterprise / B2G takes longer. Low-touch means a shorter pilot.",
  ),
  whyGapExists: entry(
    "Why it is open",
    "The structural reason attached to the local gap.",
    "One of four tags: untapped opportunity, heavy public-sector cycle, data or integration barrier, or high-capex hardware.",
    "The tag is a prompt for the first call, not a market-research verdict.",
  ),
  company: entry(
    "Company",
    "The short public name of the record.",
    "The legal name is stored separately when it exists. The table shows the normalized short name.",
    "Click the name to open the record. The external icon is the company's own site.",
  ),
  country: entry(
    "Country",
    "The country inferred from the public location text.",
    "A country or city phrase in the source is mapped to one country name.",
    "The TR and EU filters use this field.",
  ),
  vertical: entry(
    "Vertical",
    "Which of the four thesis areas the product falls into.",
    "Cybersecurity, defense, energy, and industrial AI lexicons are scored. Finance and consumer text is dropped.",
    "A wrong vertical means the wrong neighbors. Open the source sentence when unsure.",
  ),
  triage: entry(
    "Triage",
    "Where the candidate sits in the analyst workflow.",
    "Status is INBOX, SHORTLIST, FIRST_CALL, IC_MEMO, or PASSED. PASSED can carry a reason tag. The value stays in this browser only.",
    "Hide passed removes PASSED rows. SHORTLIST stays aligned with the bookmark.",
  ),
  openRecord: entry(
    "Open record",
    "The row actions for inspect, shortlist, and dossier.",
    "Open dossier moves to workspace 3. The shortlist collects marked rows.",
    "The action is not a score. Open the dossier to read the evidence.",
  ),
};

export const METRIC_GLOSSARY: Record<Locale, MetricGlossary> = { tr, en };

export function glossaryEntry(locale: Locale, key: MetricKey): GlossaryEntry {
  const root = METRIC_GLOSSARY[locale] as unknown as Record<string, unknown>;
  const value = key.split(".").reduce<unknown>((node, part) => {
    if (!node || typeof node !== "object") return undefined;
    return (node as Record<string, unknown>)[part];
  }, root);
  if (!value || typeof value !== "object" || typeof (value as GlossaryEntry).title !== "string") {
    throw new Error(`Missing glossary entry ${locale}:${key}`);
  }
  return value as GlossaryEntry;
}

export function walkGlossary(glossary: MetricGlossary, visit: (entry: GlossaryEntry) => void): void {
  const walk = (value: unknown) => {
    if (!value || typeof value !== "object") return;
    const record = value as Record<string, unknown>;
    if (typeof record.title === "string") visit(record as unknown as GlossaryEntry);
    for (const [key, child] of Object.entries(record)) {
      if (key === "title" || key === "whatItMeasures" || key === "howItsCalculated" || key === "howToInterpret") continue;
      walk(child);
    }
  };
  walk(glossary);
}
