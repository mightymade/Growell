/**
 * "What to do now" steps in Luganda, sentence by sentence (the English is in
 * supabase/functions/_shared/advice.ts). DRAFT: these tell farmers what to
 * do, including what NOT to do with fertiliser and sprays, so a Luganda
 * speaker who knows farming must check every line before farmers rely on
 * them. Any step missing here is shown in English.
 */
export const LG_ADVICE: Record<string, string> = {
  "Dig a small hole next to a few plants, as deep as your hand. If the soil is dry at that depth, the crop is short of water.":
    "Sima akanya akatono okumpi n'ebimera bitono, nga kawanvu ng'omukono gwo. Ettaka bwe liba nga likalu ku buwanvu obwo, ebirime bibulwa amazzi.",
  "If you can water, do it early in the morning or in the evening, at the base of the plants, so less is lost to the sun.":
    "Bw'oba osobola okufukirira, kikole ku makya ennyo oba akawungeezi, ku ntandikwa y'ebimera, amazzi galemenga kukalira mu musana.",
  "Cover the soil between the rows with mulch, such as dry grass or crop leftovers, to keep the moisture in.":
    "Bikka ettaka wakati w'ennyiriri n'ebisaaniko, ng'essubi ekkalu oba ebisigalira by'ebirime, okukuuma obunnyogovu.",
  "Pull weeds now. They take the little water there is.": "Kooola omuddo kaakano. Gunywa amazzi amatono agaliwo.",
  "Don't add fertiliser to dry soil. Wait until it rains or you have watered.":
    "Toteeka ebigimusa mu ttaka ekkalu. Linda enkuba etonnye oba ng'omaze okufukirira.",
  "Walk the field and look for standing water, especially in low spots.":
    "Tambula mu nnimiro olabe amazzi agatereddewo, naddala mu bifo ebya wansi.",
  "Open shallow channels so water can run off the field, and clear any that are blocked.":
    "Sima emikutu emitono amazzi gafulumenga mu nnimiro, era ggulawo egyo egizibye.",
  "Keep off very wet soil where you can. Walking and digging in it packs it down and makes drainage worse.":
    "Weewale okulinnya ku ttaka eririko amazzi amangi bw'osobola. Okulitambulirako n'okulisima kulinyigiriza, amazzi ne galemwa okukalira.",
  "Once the field has drained, look at the lower leaves. Yellowing after heavy rain can mean the rain washed plant food out of the soil.":
    "Amazzi bwe gamala okukalira, tunuulira ebikoola ebya wansi. Okukyuka kyenvu oluvannyuma lw'enkuba ennyingi kiyinza okutegeeza nti enkuba yatwala emmere y'ebimera mu ttaka.",
  "Ask your extension officer before adding fertiliser to a field that is still waterlogged.":
    "Buuza omukozi w'ebyobulimi nga tonnateeka bigimusa mu nnimiro ekyalimu amazzi amangi.",
  "Beans suffer quickly in wet soil. Look for yellow, wilting plants in low spots and check their roots for rot.":
    "Ebijanjaalo bikosebwa mangu mu ttaka eririmu amazzi amangi. Noonya ebimera ebya kyenvu ebiwotoka mu bifo ebya wansi, okebere emirandira gyabyo oba givunze.",
  "In the wettest spot, dig up one or two plants and check the roots for soft, rotting parts.":
    "Mu kifo ekisinga amazzi, siimuula ekimera kimu oba bibiri okebere emirandira oba girina ebitundu ebigonvu ebivunze.",
  "Go early in the morning, when insects are easier to find.": "Genda ku makya ennyo, ebiwuka we bisinga okulabika.",
  "Walk the field in a W shape and stop at 5 places, away from the edges. At each place, look closely at 10 plants in a row.":
    "Tambula mu nnimiro ng'okola ennukuta W, oyimirire mu bifo 5, nga si ku mbiriizi. Mu buli kifo, kebera bulungi ebimera 10 ebiddiriŋŋana.",
  "Look under the leaves and on the stems for insects, eggs, holes, spots or rotting.":
    "Tunuulira wansi w'ebikoola ne ku nduli olabe ebiwuka, amagi, ebituli, amabala oba okuvunda.",
  "Take a clear photo and show it to your sub-county agricultural extension officer before you buy anything.":
    "Kuba ekifaananyi ekirabika obulungi, okiraga omukozi w'ebyobulimi ku ggombolola yo nga tonnagula kintu kyonna.",
  "Don't spray before you know what the problem is. If you do spray, use a product a registered dealer recommends for that pest, and follow the label.":
    "Tofuuyira nga tonnamanya buzibu kye ki. Bw'oba ofuuyira, kozesa eddagala omutunzi omukakase ly'akuwa ku kiwuka ekyo, era ogoberere ebiwandiikiddwa ku ccupa.",
  "In maize, sorghum and millet, look into the funnel of young leaves at the top of the plant. Holes and fresh droppings like wet sawdust are signs of fall armyworm.":
    "Mu kasooli, muwemba ne bulo, tunuulira mu ntuuyo y'ebikoola ebito waggulu ku kimera. Ebituli n'obubi obupya obufaanana ng'obuwunga bw'embaawo obubisi bulaga ekiwuka ekiyitibwa fall armyworm.",
  "Look at the older, lower leaves. Yellowing that starts at the tip and runs down the middle of the leaf in a V shape can mean the crop needs nitrogen.":
    "Tunuulira ebikoola ebikadde ebya wansi. Okukyuka kyenvu okutandikira ku musa ne kukka wakati mu kikoola nga V kiyinza okutegeeza nti ebirime byetaaga nayitirojeni.",
  "If the yellowing is on the youngest leaves instead, it may be a different nutrient. Take a photo for your extension officer.":
    "Bwe kiba nga ebikoola ebito bye bikyuse kyenvu, kiyinza okuba ekiriisa ekirala. Kuba ekifaananyi okitwalire omukozi w'ebyobulimi.",
  "Check the soil is moist. Dry soil can cause the same yellowing even when there is food in the soil.":
    "Kakasa nti ettaka lirimu obunnyogovu. Ettaka ekkalu liyinza okuleeta okukyuka kyenvu kwe kumu ne bwe wabaawo emmere mu ttaka.",
  "Ask your extension officer which manure or fertiliser to use and how much. MAAIF's crop guides give the amounts for maize and beans.":
    "Buuza omukozi w'ebyobulimi nnakavundira oba ebigimusa ki by'olina okukozesa n'obungi. Ebitabo bya MAAIF biwa obungi bwa kasooli n'ebijanjaalo.",
  "Walk between the rows and look for weeds as tall as the crop, or taller.":
    "Tambula wakati w'ennyiriri olabe omuddo ogwenkana ebirime obuwanvu oba ogubisinga.",
  "Weed by hand or hoe while the weeds are small, before they flower and drop seed.":
    "Kooola n'emikono oba n'enkumbi ng'omuddo gukyali mutono, nga tegunnamulisa n'okusuula ensigo.",
  "Leave pulled weeds between the rows to dry, as long as they have not flowered yet.":
    "Omuddo gw'okooodde gulekere wakati w'ennyiriri gukale, kasita guba nga tegunnamulisa.",
  "In maize, sorghum and millet, look for Striga (witchweed): small plants with pink or purple flowers growing at the base of the crop. Pull them before they flower.":
    "Mu kasooli, muwemba ne bulo, noonya Striga: ebimera ebitono ebirina ebimuli ebya pinka oba ebya kakobe, ebimera ku ntandikwa y'ebirime. Bikuule nga tebinnamulisa.",
  "Check whether the crop is close to harvest: grains, pods or cobs drying, and leaves yellowing from the bottom up.":
    "Kebera oba ebirime binaatera okukungulwa: empeke, ebisusunku oba ebikongoliro nga bikala, n'ebikoola nga bikyuka kyenvu okuva wansi okudda waggulu.",
  "If it is, this is normal. Plan your harvest, and get bags and a dry storage place ready.":
    "Bwe kiba bwe kityo, kino kya bulijjo. Teekateeka okukungula, era weetegeke ensawo n'ekifo ekikalu eky'okuterekamu.",
  "If the crop is still far from harvest, or only part of the field is drying, walk the field and look for pests or water problems.":
    "Ebirime bwe biba nga bikyali wala okukungulwa, oba ekitundu kyokka eky'ennimiro kye kikala, tambula mu nnimiro onoonye ebiwuka oba obuzibu bw'amazzi.",
  "If you harvested or cleared the field, you don't need to do anything.": "Bw'oba wakungula oba walongoosa ennimiro, tolina ky'olina kukola.",
  "If not, go and look as soon as you can. Animals, fire or someone else clearing the land can cause a sudden drop like this.":
    "Bwe kitaba bwe kityo, genda olabe amangu ddala. Ebisolo, omuliro oba omuntu omulala okulongoosa ettaka biyinza okuleeta okukendeera okw'amangu ng'okwo.",
  "When you plant again, update the crop and planting date in Growell so your alerts stay right.":
    "Bw'onoddamu okusimba, kyusa ekirime n'olunaku lw'okusimba mu Growell, okulabula kwo kusigale nga kutuufu.",
  "Nothing to do yet. Growell checks again on the next clear satellite image, usually within a few days.":
    "Tewali ky'okola kaakano. Growell ejja kuddamu okukebera ku kifaananyi kya setilayiti ekiddako ekirabika obulungi, ebiseera ebisinga mu nnaku ntono.",
  "If you are near the field, a quick look will tell you whether something is really wrong.":
    "Bw'oba oli kumpi n'ennimiro, okutunuulira akaseera katono kujja kukulaga oba ddala waliwo obuzibu.",
  "Open the field in Growell and check that the outline covers only your crop, not paths, trees, buildings or a neighbour's field.":
    "Ggulawo ennimiro mu Growell okakase nti ensalo ezingiramu ebirime byo byokka, so si amakubo, emiti, ennyumba oba ennimiro ya muliraanwa.",
  "If it doesn't, redraw the outline.": "Bwe kitaba bwe kityo, ddamu okuba ensalo.",
  "Very small fields are hard to see from space, so their readings can jump about. A field bigger than about a quarter of an acre gives steadier readings.":
    "Ennimiro entono ennyo zizibu okulabibwa okuva mu bwengula, n'olwekyo ebipimo byazo bisobola okukyukakyuka. Ennimiro esinga kimu kya kuna kya yiika ewa ebipimo ebisinga okuba ebinywevu.",
};
