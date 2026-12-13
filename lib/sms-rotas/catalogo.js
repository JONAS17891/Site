const { rota, uidDoLogin, kdefy, traduzir, precoCliente, brl, descontoDe } = require('../sms');

const cache = new Map(); // guarda por 60s por padrão para não gastar o limite da Kdefy (120 requisições/min na conta)

const ISO = {
  73:'BR',74:'AF',31:'ZA',155:'AL',43:'DE',76:'AO',181:'AI',169:'AG',53:'SA',58:'DZ',39:'AR',148:'AM',179:'AW',175:'AU',50:'AT',
  35:'AZ',122:'BS',145:'BH',60:'BD',118:'BB',82:'BE',124:'BZ',120:'BJ',51:'BY',92:'BO',108:'BA',123:'BW',121:'BN',83:'BG',
  152:'BF',119:'BI',158:'BT',186:'CV',41:'CM',24:'KH',36:'CA',111:'QA',2:'KZ',42:'TD',151:'CL',3:'CN',77:'CY',196:'SG',
  33:'CO',133:'KM',27:'CI',93:'CR',45:'HR',113:'CU',172:'DK',168:'DJ',126:'DM',21:'EG',101:'SV',95:'AE',105:'EC',176:'ER',
  141:'SK',59:'SI',56:'ES',106:'SZ',187:'US',34:'EE',71:'ET',189:'FJ',4:'PH',163:'FI',78:'FR',154:'GA',28:'GM',38:'GH',
  128:'GE',201:'GI',127:'GD',129:'GR',160:'GP',94:'GT',131:'GY',162:'GF',68:'GN',167:'GQ',130:'GW',26:'HT',48:'NL',88:'HN',
  14:'HK',84:'HU',30:'YE',170:'KY',22:'IN',6:'ID',57:'IR',47:'IQ',23:'IE',132:'IS',13:'IL',86:'IT',103:'JM',182:'JP',
  116:'JO',203:'XK',100:'KW',25:'LA',136:'LS',49:'LV',153:'LB',135:'LR',102:'LY',200:'LI',44:'LT',165:'LU',20:'MO',
  183:'MK',17:'MG',7:'MY',137:'MW',159:'MV',69:'ML',199:'MT',37:'MA',157:'MU',114:'MR',54:'MX',5:'MM',80:'MZ',85:'MD',
  144:'MC',72:'MN',171:'ME',180:'MS',138:'NA',81:'NP',90:'NI',139:'NE',19:'NG',204:'NU',174:'NO',185:'NC',67:'NZ',107:'OM',
  188:'PS',112:'PA',79:'PG',66:'PK',87:'PY',65:'PE',15:'PL',97:'PR',117:'PT',8:'KE',11:'KG',16:'GB',125:'CF',18:'CD',
  150:'CG',109:'DO',146:'RE',32:'RO',140:'RW',198:'WS',164:'LC',134:'KN',178:'ST',166:'VC',184:'SC',61:'SN',115:'SL',
  29:'RS',110:'SY',149:'SO',64:'LK',98:'SD',177:'SS',46:'SE',173:'CH',142:'SR',52:'TH',55:'TW',143:'TJ',9:'TZ',63:'CZ',
  91:'TL',99:'TG',104:'TT',89:'TN',161:'TM',62:'TR',1:'UA',75:'UG',156:'UY',40:'UZ',70:'VE',10:'VN',147:'ZM',96:'ZW'
};

async function cacheado(chave, buscar, ttl = 60000) {
  const c = cache.get(chave);
  if (c && Date.now() - c.t < ttl) return c.v;
  const v = await buscar();
  cache.set(chave, { t: Date.now(), v });
  return v;
}

// GET /api/sms/catalogo                              -> lista de países
// GET /api/sms/catalogo?country=73                   -> serviços do país, com o preço que o CLIENTE paga (já com o desconto da fidelidade)
// GET /api/sms/catalogo?country=36&service=wa&type=v -> preço real daquele tipo (sms | voice | call)
// O cache guarda só os preços da Kdefy (iguais para todos); o desconto é aplicado por cliente depois do cache.
module.exports = rota('GET', async (req, res) => {
  const uid = await uidDoLogin(req);
  const country = String(req.query.country || '');
  try {
    if (!country) {
      const lista = await cacheado('paises', async () => (await kdefy('/countries')).countries || []);
      return res.json({
        data: lista.map(c => ({
          id: c.id,
          code: String(c.id),
          iso: ISO[Number(c.id)] || null,
          name: c.name,
          dial_code: c.dial_code
        }))
      });
    }
    if (!/^\d{1,6}$/.test(country)) return res.status(400).json({ error: { code: 'DADOS_INVALIDOS', message: 'País inválido.' } });

    const pct = await descontoDe(uid);

    const service = String(req.query.service || '');
    if (service) {
      const tipo = ['sms', 'voice', 'call'].includes(String(req.query.type)) ? String(req.query.type) : 'sms';
      if (!/^[A-Za-z0-9_-]{1,32}$/.test(service)) return res.status(400).json({ error: { code: 'DADOS_INVALIDOS', message: 'Serviço inválido.' } });
      const o = await cacheado('ofertas:' + country + ':' + service + ':' + tipo, () => kdefy('/offers', { country, service, type: tipo }), 15000);
      const faixas = (o.offers || []).filter(f => Number(f.available) >= 5 && Number(f.price_brl) > 0);
      if (!faixas.length) return res.json({ data: { available: false } });
      const cents = precoCliente(Math.min(...faixas.map(f => Number(f.price_brl))), pct);
      return res.json({ data: { available: true, priceCents: cents, price: brl(cents) } });
    }

    const lista = await cacheado('servicos:' + country, async () => (await kdefy('/services', { country })).services || []);
    return res.json({
      data: lista
        .filter(s => s.from_price_brl != null && Number(s.from_price_brl) > 0)
        .map(s => {
          const cents = precoCliente(s.from_price_brl, pct);
          return { code: s.code, name: s.name, count: s.available, priceCents: cents, price: brl(cents) };
        })
    });
  } catch (e) { throw traduzir(e); }
});
