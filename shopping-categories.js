function normalize(name) {
  return name.toLocaleLowerCase('it-IT').normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const categoryDefinitions = [
  ['Frutta', `
    mela, mele, pera, pere, banana, banane, arancia, arance, aranci, mandarino, mandarini, clementina, clementine,
    limone, limoni, lime, pompelmo, pompelmi, kiwi, ananas, mango, manghi, papaya, papaia, avocado, cocco, cocchi,
    fragola, fragole, mirtillo, mirtilli, lampone, lamponi, mora, more, ribes, frutti di bosco, pesca, pesche,
    nettarina, nettarine, albicocca, albicocche, prugna, prugne, susina, susine, ciliegia, ciliegie, amarena, amarene,
    melone, meloni, anguria, angurie, uva, fico, fichi, melagrana, melagrane, melograno, melograni, cachi, kaki,
    castagna, castagne, macedonia, macedonie, frutta fresca, frutta
  `],
  ['Verdura e ortaggi', `
    pomodoro, pomodori, pomodorino, pomodorini, zucchina, zucchine, zucchino, zucchini, melanzana, melanzane,
    peperone, peperoni, cetriolo, cetrioli, carota, carote, patata, patate, patata dolce, patate dolci, batata, batate,
    zucca, zucche, insalata, insalate, lattuga, lattughe, iceberg, valeriana, rucola, radicchio, radicchi, indivia,
    broccolo, broccoli, cavolfiore, cavolfiori, cavolo, cavoli, verza, verze, cavolo nero, cavolo cappuccio,
    spinaci, spinacio, bietola, bietole, cicoria, cicorie, cime di rapa, finocchio, finocchi, sedano, porro, porri,
    cipolla, cipolle, scalogno, scalogni, aglio, asparago, asparagi, carciofo, carciofi, rapa, rape, ravanello,
    ravanelli, barbabietola, barbabietole, fungo, funghi, champignon, porcino, porcini, pleurotus, fagiolino,
    fagiolini, taccola, taccole, germoglio, germogli, basilico fresco, prezzemolo fresco, erbe aromatiche, verdura, verdure,
    ortaggio, ortaggi, insalata pronta, minestrone pronto, minestroni pronti, crocchetta di patate, crocchette di patate
  `],
  ['Carne', `
    pollo, polli, tacchino, tacchini, manzo, manzi, vitello, vitelli, bovino, bovini, suino, suini, maiale, maiali,
    agnello, agnelli, capretto, capretti, coniglio, conigli, anatra, anatre, faraona, faraone, hamburger,
    bistecca, bistecche, fettina, fettine, filetto di manzo, filetti di manzo, petto di pollo, petti di pollo,
    coscia, cosce, sovracoscia, sovracosce, fesa di tacchino, carne, carni, carne macinata, macinato, spezzatino,
    arrosto, arrosti, lonza, lonze, costoletta, costolette, braciola, braciole, salsiccia, salsicce, salamella,
    salamelle, fegato, trippa, frattaglie, polmone, polmoni, pollo arrosto, crocchetta di pollo, crocchette di pollo
  `],
  ['Pesce e frutti di mare', `
    tonno, tonni, salmone, salmoni, merluzzo, merluzzi, nasello, naselli, orata, orate, branzino, branzini,
    spigola, spigole, sgombro, sgombri, sardina, sardine, alice, alici, acciuga, acciughe, trota, trote,
    sogliola, sogliole, platessa, platesse, rana pescatrice, pesce spada, baccalà, stoccafisso, halibut,
    rombo, rombi, ricciola, ricciole, cernia, cernie, dentice, dentici, seppia, seppie, gambero, gamberi,
    gamberetto, gamberetti, mazzancolla, mazzancolle, scampo, scampi, astice, astici, aragosta, aragoste,
    cozza, cozze, vongola, vongole, ostrica, ostriche, capasanta, capesante, calamaro, calamari,
    totano, totani, polpo, polpi, moscardino, moscardini, surimi, bottarga, frutti di mare, pesce, sushi, crocchetta di pesce, crocchette di pesce
  `],
  ['Salumi e affettati', `
    prosciutto, prosciutti, prosciutto cotto, prosciutto crudo, bresaola, speck, mortadella, mortadelle, salame,
    salami, pancetta, pancette, guanciale, guanciali, coppa, coppe, capocollo, capocolli, lardo,
    fesa di tacchino affettata, fesa di tacchino affettato, arrosto di pollo affettato, porchetta, wurstel, würstel, affettato, affettati,
    salume, salumi
  `],
  ['Latte, formaggi e uova', `
    latte, yogurt, yogurt greco, skyr, kefir, uovo, uova, albume, albumi, tuorlo, tuorli, burro, panna, panna da cucina,
    ricotta, ricotte, mozzarella, mozzarelle, burrata, burrate, stracciatella, fiocchi di latte, crescenza,
    stracchino, robiola, mascarpone, parmigiano, grana padano, pecorino, gorgonzola, taleggio, fontina, asiago,
    feta, brie, camembert, cheddar, emmental, provola, provole, scamorza, scamorze, caciotta, caciotte,
    formaggio, formaggi, formaggio spalmabile, sottiletta, sottilette, formaggino, formaggini
  `],
  ['Prodotti vegetali', `
    tofu, tempeh, seitan, edamame, burger vegetale, burger vegetali, hamburger vegetale, hamburger vegetali,
    polpetta vegetale, polpette vegetali, soia testurizzata, soia, latte di soia, latte di avena, latte d'avena,
    latte di mandorla, latte di mandorle, latte di riso, latte di cocco, bevanda vegetale, bevande vegetali,
    bevanda di soia, bevanda di avena, bevanda d'avena, bevanda di mandorla, bevanda di riso, yogurt vegetale,
    formaggio vegetale, formaggi vegetali, panna vegetale, margarina
  `],
  ['Legumi, frutta secca e semi', `
    legume, legumi, cece, ceci, fagiolo, fagioli, lenticchia, lenticchie, pisello, piselli, fava, fave, lupino,
    lupini, cicerchia, cicerchie, borlotto, borlotti, cannellino, cannellini, azuki, mandorla, mandorle, noce, noci,
    nocciola, nocciole, pistacchio, pistacchi, anacardo, anacardi, arachide, arachidi, pinolo, pinoli,
    noce pecan, noci pecan, macadamia, semi di chia, semi di lino, semi di girasole, semi di zucca, semi di sesamo,
    semi di canapa, seme, semi, uvetta, dattero, datteri, fichi secchi, fico secco, albicocche secche,
    albicocca secca, frutta secca, frutta disidratata, burro di arachidi, crema di mandorle, hummus
  `],
  ['Pasta, pane, cereali', `
    pasta, spaghetti, penna, penne, fusillo, fusilli, rigatoni, rigatone, maccherone, maccheroni, tagliatella,
    tagliatelle, fettuccina, fettuccine, linguina, linguine, orecchietta, orecchiette, trofia, trofie,
    lasagna, lasagne, raviolo, ravioli, tortellino, tortellini, gnocco, gnocchi, riso, basmati, jasmine,
    arborio, carnaroli, risotto, risotti, farro, orzo, avena, miglio, sorgo, quinoa, amaranto, grano saraceno,
    couscous, cous cous, bulgur, polenta, semola, farina, farine, amido, fecola, noodle, noodles, vermicelli di riso,
    pane, panino, panini, baguette, ciabatta, ciabatte, rosetta, rosette, pane integrale, pane in cassetta,
    pancarrè, pancarre, piadina, piadine, tortilla, tortillas, wrap, focaccia, focacce, pizza, pizze, pinsa, pinse,
    grissino, grissini, cracker, crackers, tarallo, taralli, crostino, crostini, galletta, gallette, frisella,
    friselle, fetta biscottata, fette biscottate, pangrattato, cereale, cereali, cereali da colazione,
    muesli, granola, corn flakes, porridge, fiocchi d'avena, fiocchi di avena, riso soffiato, insalata di riso,
    lasagne pronte, risotto pronto, panino farcito, panini farciti, tramezzino, tramezzini, arancino, arancini, supplì
  `],
  ['Dolci e snack', `
    biscotto, biscotti, frollino, frollini, savoiardo, savoiardi, nutella, crema spalmabile al cacao, brioche,
    brioches, cornetto, cornetti, croissant, merendina, merendine, pancake, pancakes, waffle, waffles,
    cioccolato, cioccolata, cioccolatino, cioccolatini, cacao, caramella, caramelle, lecca lecca, chewing gum,
    gomma da masticare, gomme da masticare, torrone, nougat, pralina, praline, patatina, patatine, popcorn,
    pop corn, nachos, salatino, salatini, snack, barretta, barrette, torta, torte, crostata, crostate,
    pasticcino, pasticcini, muffin, budino, budini, dessert, tiramisù, zucchero a velo, decorazioni per dolci,
    salame di cioccolato
  `],
  ['Dispensa, conserve e condimenti', `
    olio, olio extravergine, aceto, aceto balsamico, sale, zucchero, dolcificante, dolcificanti, stevia,
    eritritolo, pepe, peperoncino, peperoncini, paprika, curry, curcuma, cumino, origano, rosmarino, cannella,
    noce moscata, zafferano, spezia, spezie, aroma, aromi, vaniglia, passata, pelato, pelati, concentrato di pomodoro,
    sugo, sughi, ragù, pesto, maionese, ketchup, senape, salsa, salse, salsa di soia, salsa barbecue, tahina,
    salsa piccante, dressing, oliva, olive, cappero, capperi, sottaceto, sottaceti, sottolio, sottoli,
    dado da brodo, dadi da brodo, brodo, insaporitore, insaporitori, lievito, bicarbonato, gelatina alimentare,
    conserva, conserve, pomodori secchi, pomodoro secco, marmellata, marmellate, confettura, confetture, miele
  `],
  ['Surgelati e gelati', `
    surgelato, surgelati, surgelata, surgelate, congelato, congelati, congelata, congelate,
    verdura surgelata, verdure surgelate, frutta surgelata, pesce surgelato, carne surgelata, bastoncini di pesce,
    nuggets surgelati, pizza surgelata, patatine surgelate, minestrone surgelato, gelato, gelati, sorbetto, sorbetti,
    ghiacciolo, ghiaccioli
  `],
  ['Acqua e bevande', `
    acqua, acqua naturale, acqua frizzante, acqua minerale, succo, succhi, succo di frutta, spremuta, spremute,
    nettare, nettari, bibita, bibite, cola, coca cola, pepsi, aranciata, aranciate, limonata, limonate, cedrata,
    cedrate, chinotto, chinotti, tonica, ginger ale, ginger beer, tè freddo, the freddo, bevanda energetica,
    bevande energetiche, energy drink, bevanda isotonica, sport drink, sciroppo per bevande, caffè, caffe,
    cappuccino, cappuccini, orzo solubile, tè, tea, the, tisana, tisane, infuso, infusi, camomilla
  `],
  ['Vini, birre e alcolici', `
    birra, birre, vino, vini, vino rosso, vino bianco, rosato, prosecco, spumante, spumanti, champagne,
    grappa, grappe, amaro, amari, limoncello, whisky, whiskey, vodka, gin, rum, tequila, liquore, liquori,
    vermouth, aperitivo alcolico, aperitivi alcolici
  `],
  ['Integratori e prodotti sportivi', `
    integratore, integratori, proteine in polvere, whey, caseina, creatina, bcaa, eaa, aminoacido, aminoacidi,
    multivitaminico, multivitaminici, vitamina, vitamine, minerali, magnesio, potassio, omega 3, omega3, collagene,
    glutammina, pre workout, maltodestrina, maltodestrine, elettrolita, elettroliti, gel energetico, gel energetici,
    barretta proteica, barrette proteiche, shake proteico, shake proteici, gainer
  `],
  ['Cura della persona', `
    shampoo, balsamo, bagnoschiuma, docciaschiuma, sapone, saponi, deodorante, deodoranti, profumo, profumi,
    dentifricio, dentifrici, spazzolino, spazzolini, filo interdentale, collutorio, crema viso, crema corpo,
    crema mani, crema solare, creme solari, rasoio, rasoi, lametta, lamette, schiuma da barba, dischetto di cotone,
    dischetti di cotone, cotton fioc, assorbente, assorbenti, salvaslip, fazzoletto, fazzoletti, latte detergente
  `],
  ['Pulizia e prodotti per la casa', `
    detersivo, detersivi, ammorbidente, candeggina, detergente, detergenti, disinfettante, disinfettanti,
    sgrassatore, sgrassatori, anticalcare, detergente per vetri, detergente per pavimenti, detersivo piatti,
    detersivo per piatti, pastiglie lavastoviglie, pastiglia lavastoviglie, brillantante, spugna, spugne,
    strofinaccio, strofinacci, panno in microfibra, panni in microfibra, carta igienica, carta assorbente, scottex,
    sacchetto della spazzatura, sacchetti della spazzatura, guanto, guanti, pellicola alimentare, carta forno,
    carta stagnola, deodorante per ambienti
  `],
  ['Animali domestici', `
    crocchetta, crocchette, cibo per cani, cibo per gatti, bocconcini per animali, bocconcini per cani,
    bocconcini per gatti, bocconcino per animali, paté per animali, paté per cani, paté per gatti, lettiera,
    lettiere, sabbia per gatti, snack per cani, snack per gatti, tappetino assorbente, tappetini assorbenti,
    traversina, traversine, sacchetti igienici, sacchetto igienico, mangime per uccelli, mangime per pesci, mangime
  `],
  ['Prima infanzia', `
    pannolino, pannolini, salviettina, salviettine, omogeneizzato, omogeneizzati, latte artificiale,
    latte in polvere per neonati, pastina per bambini, crema di riso, crema di mais, acqua per neonati,
    biberon, ciuccio, ciucci
  `]
];

const priorityDefinitions = [
  ['Animali domestici', 'cibo per cani, cibo per gatti, per cani, per gatti, per animali, mangime per pesci, mangime per uccelli'],
  ['Prima infanzia', 'per neonati, per bambini, latte artificiale, omogeneizzato, omogeneizzati'],
  ['Pulizia e prodotti per la casa', 'deodorante per ambienti, detersivo piatti, detersivo per piatti, carta forno, carta igienica, carta assorbente, pellicola alimentare'],
  ['Cura della persona', 'latte detergente, crema solare, crema viso, crema corpo, crema mani'],
  ['Surgelati e gelati', 'surgelato, surgelati, surgelata, surgelate, congelato, congelati, congelata, congelate, gelato, gelati, sorbetto, sorbetti, ghiacciolo, ghiaccioli, bastoncini di pesce'],
  ['Integratori e prodotti sportivi', 'proteine in polvere, pre workout']
];

function compile(definitions) {
  return definitions.map(([category, words]) => ({
    category,
    terms: [...new Set(words.split(',').map(normalize).filter(Boolean))]
  }));
}

const categories = compile(categoryDefinitions);
const priorities = compile(priorityDefinitions);
export const shoppingCategories = [...categories.map(({ category }) => category), 'Altro'];

export function shoppingCategory(name) {
  const query = ' ' + normalize(name) + ' ';
  for (const { category, terms } of priorities) {
    if (terms.some(term => query.includes(' ' + term + ' '))) return category;
  }
  let best = null;
  for (const { category, terms } of categories) {
    for (const term of terms) {
      const position = query.indexOf(' ' + term + ' ');
      if (position === -1) continue;
      if (!best || position < best.position || (position === best.position && term.length > best.length)) {
        best = { category, position, length: term.length };
      }
    }
  }
  return best?.category ?? (/\bbocconcin[oi]\b/.test(query) ? 'Animali domestici' : 'Altro');
}
