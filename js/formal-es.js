// Retoques ligeros de la traducción rápida (Firefox Translations o Chrome), sin modelos: solo reglas, en menos de una
// milésima de segundo por frase. Se usan en todos los equipos y son la única corrección en los que no tienen tarjeta gráfica.
//   formal(es, en): pasa el «tú» a «usted» en una traducción al español. Los dos traductores rápidos tutean en una de
//     cada cuatro frases de llamadas, y un intérprete trata de «usted».
//   keepData(out, src): devuelve su valor original a un teléfono, un número o un correo que la traducción cambió
//     (Firefox escribió «305-55-0198» por 305-555-0198).
// Regla general: ante la duda, no se toca nada. Prueba: bench/traduccion/usted.mjs.

// ---------- Verbos ----------
// Se generan las formas de «tú» de estos verbos. «:» indica el cambio de la vocal con acento: ie, ue, i, ú/í.
const VERBS = `abandonar abrazar aceptar acelerar acercar aclarar acompañar aconsejar acostar:ue acostumbrar activar actualizar actuar:ú acumular
adelantar administrar aflojar agarrar agendar agregar aguantar aguardar ahorrar ajustar alcanzar alegrar alejar alimentar aliviar almorzar:ue alquilar alzar
amamantar amar analizar andar animar anotar apagar aparcar apellidar aplastar aplicar apoyar apretar:ie aprovechar apuntar arrancar arreglar arrepentir:iei arriesgar asegurar asustar
atrasar aumentar autorizar avanzar averiguar avisar ayudar ayunar bajar bañar barrer beber bloquear bordar borrar brindar bromear buscar calcular calentar:ie calificar callar calmar cambiar
caminar cancelar cansar cargar casar causar cenar cepillar cerrar:ie chequear cobrar cocinar colgar:ue colocar combinar comentar comenzar:ie comer comparar compartir completar comprar comprender
comprobar:ue comunicar concentrar conectar confiar:í confirmar confundir conservar considerar consultar consumir contactar contar:ue contestar continuar:ú contratar controlar conversar cooperar copiar corregir:i correr cortar
coser costar:ue crear cubrir cuidar cumplir cuestionar dañar deber decidir declarar dedicar dejar deletrear demostrar:ue depender depositar desactivar desayunar descansar descargar desconectar
describir desear deshacer despedir:i despertar:ie desplazar detallar devolver:ue dibujar diseñar disculpar discutir disfrutar disponer doblar donar dormir:ueu duchar dudar durar echar elevar elegir:i eliminar embarazar empeorar empezar:ie empujar
encargar encender:ie encontrar:ue enfermar enfocar enfrentar enojar enroscar enseñar entender:ie enterar entrar entregar enviar:í equivocar escanear escoger escribir escuchar escupir esforzar:ue esperar estacionar estirar estornudar estresar estudiar evitar evaluar:ú
exagerar examinar existir experimentar explicar expresar extender:ie extrañar faltar fallar fijar financiar finalizar firmar formar frotar fumar funcionar ganar gastar girar golpear grabar gritar guardar gustar hablar heredar hidratar hinchar hospitalizar
identificar imaginar importar imprimir indicar informar ingresar iniciar inscribir insertar insistir inspirar instalar intentar interesar interpretar interrumpir invertir:iei investigar inyectar invitar juntar jurar lanzar lastimar lavar levantar
limpiar llamar llegar llenar llevar llorar lograr luchar mandar manejar marcar masticar mejorar mencionar mentir:iei merecer meter mezclar mirar molestar montar morder:ue mostrar:ue mover:ue mudar nadar necesitar negar:ie notar notificar observar
ocupar ofrecer olvidar operar opinar ordenar organizar orinar pagar parar parecer participar pasar pasear pedir:i pegar pensar:ie perder:ie perdonar permitir pesar pisar planear planificar platicar practicar preferir:iei preguntar preocupar preparar presentar presionar prestar probar:ue
procurar programar prometer pronunciar proporcionar proteger publicar quedar quejar quemar quitar rascar realizar rechazar recargar recetar recibir reclamar recoger recomendar:ie reconocer recordar:ue recostar:ue recuperar reducir reemplazar referir:iei regalar
registrar regresar reiniciar relajar rellenar renovar:ue reparar repetir:i reponer reportar requerir:iei resbalar reservar resfriar:í resolver:ue respetar respirar responder retirar retorcer:ue retrasar revisar robar romper sacar salvar sanar saltar sangrar secar seleccionar
sentar:ie sentir:iei separar servir:i significar sincronizar solicitar soltar:ue sonar:ue soñar:ue soplar soportar subir sudar sufrir sugerir:iei sujetar superar suspender tapar tardar temer teclear terminar tirar tocar tomar toser trabajar traducir transferir:iei tragar tranquilizar tratar tropezar:ie
ubicar usar utilizar vaciar:í validar vender verificar vestir:i viajar vigilar visitar vivir volar:ue volver:ue voltear vomitar votar conducir conocer nacer crecer agradecer establecer obedecer padecer permanecer pertenecer aparecer desaparecer producir introducir
construir destruir incluir influir disminuir contribuir sustituir huir concluir acudir añadir asistir aprender atender:ie coger defender:ie dividir encoger exigir dirigir fingir hervir:iei impedir:i medir:i morir:ueu ocurrir partir prohibir recorrer reír residir sorprender sobrevivir sostener vencer
sumergir enjuagar exprimir flexionar inclinar inhalar exhalar apoyar colaborar conseguir perseguir seguir jugar:ue regar:ie rogar:ue adivinar apurar arrastrar bordar enhebrar tensar planchar estampar coordinar rendir:i abrir acabar orientar obligar limitar descubrir amarrar atar ensartar sumar restar cruzar peinar afeitar encantar recomenzar:ie repasar repartir desvestir:i divertir:iei convertir:iei cocer:ue doler:ue gestionar justificar tolerar
representar reclinar desmayar marear drogar vacunar inmunizar embarcar presionar pulsar oprimir teclear acceder desinstalar configurar resetear cotizar facturar reembolsar rembolsar abonar adjuntar reenviar:í pinchar clicar cliquear deslizar arrodillar agachar`.split(/\s+/);

// Verbos irregulares: [él presente, usted imperativo/subjuntivo, futuro (raíz), tú pretérito, él pretérito, tú imperativo]
const IRR = {
  tener: ['tiene', 'tenga', 'tendr', 'tuviste', 'tuvo', 'ten'], venir: ['viene', 'venga', 'vendr', 'viniste', 'vino', 'ven'],
  poner: ['pone', 'ponga', 'pondr', 'pusiste', 'puso', 'pon'], hacer: ['hace', 'haga', 'har', 'hiciste', 'hizo', 'haz'],
  decir: ['dice', 'diga', 'dir', 'dijiste', 'dijo', 'di'], poder: ['puede', 'pueda', 'podr', 'pudiste', 'pudo', ''],
  querer: ['quiere', 'quiera', 'querr', 'quisiste', 'quiso', ''], saber: ['sabe', 'sepa', 'sabr', 'supiste', 'supo', ''],
  traer: ['trae', 'traiga', 'traer', 'trajiste', 'trajo', 'trae'], salir: ['sale', 'salga', 'saldr', 'saliste', 'salió', 'sal'],
  caer: ['cae', 'caiga', 'caer', 'caíste', 'cayó', ''], oír: ['oye', 'oiga', 'oir', 'oíste', 'oyó', 'oye'],
  leer: ['lee', 'lea', 'leer', 'leíste', 'leyó', 'lee'], creer: ['cree', 'crea', 'creer', 'creíste', 'creyó', ''],
  ver: ['ve', 'vea', 'ver', 'viste', 'vio', ''], dar: ['da', 'dé', 'dar', 'diste', 'dio', 'da'],
  ir: ['va', 'vaya', 'ir', 'fuiste', 'fue', ''], ser: ['', 'sea', 'ser', 'fuiste', 'fue', ''],
  estar: ['está', 'esté', 'estar', 'estuviste', 'estuvo', ''], haber: ['ha', 'haya', 'habr', 'hubiste', 'hubo', ''],
  reír: ['ríe', 'ría', 'reir', 'reíste', 'rio', 'ríe'], andar: ['anda', 'ande', 'andar', 'anduviste', 'anduvo', 'anda'],
};
const PREFIXED = { mantener: 'man', obtener: 'ob', contener: 'con', detener: 'de', sostener: 'sos', disponer: 'dis', reponer: 're', suponer: 'su', proponer: 'pro', exponer: 'ex', deshacer: 'des', convenir: 'con', prevenir: 'pre', atraer: 'a', sonreír: 'son' };
for (const [v, pre] of Object.entries(PREFIXED)) {
  const base = v.slice(pre.length);
  IRR[v] = IRR[base].map((f, i) => (!f ? '' : i === 5 && f === 'ten' ? `${pre}tén` : i === 5 && f === 'pon' ? `${pre}pón` : pre + f));
}

const tuForm = new Map();   // «tienes» -> «tiene»
const command = new Map();  // imperativo de tú (sin tildes) -> imperativo de usted: «toma» -> «tome»
const infinitives = new Set();
const noAccents = (s) => s.replace(/[áéíóú]/g, (c) => 'aeiou'['áéíóú'.indexOf(c)]);
const put = (a, b) => { if (a && b && a !== b && !tuForm.has(a)) tuForm.set(a, b); };

function stemOf(root, change) {
  const swap = (from, to) => { const i = root.lastIndexOf(from); return i < 0 ? root : root.slice(0, i) + to + root.slice(i + 1); };
  if (!change) return root;
  if (change.startsWith('ie')) return swap('e', 'ie');
  if (change.startsWith('ue')) return swap(root.endsWith('jug') ? 'u' : 'o', 'ue');
  if (change === 'i') return swap('e', 'i');
  return root.slice(0, -1) + change; // enví-, continú-
}
function regular(v, change) {
  const end = noAccents(v.slice(-2)), root = v.slice(0, -2), st = stemOf(root, change);
  const uir = end === 'ir' && /[^gq]u$/.test(root);
  let pres, subj, pret, past, imp;
  if (end === 'ar') {
    pres = `${st}a`;
    const s = st.replace(/c$/, 'qu').replace(/g$/, 'gu').replace(/z$/, 'c');
    subj = `${/gu$/.test(st) ? st.slice(0, -1) + 'ü' : s}e`;
    pret = `${root}aste`; past = `${root}ó`; imp = [`${root}aba`, `${root}ara`, `${root}ase`];
  } else {
    pres = `${uir ? root + 'y' : /gu$/.test(st) && end === 'ir' ? st : st}e`;
    subj = `${uir ? root + 'y' : /[aeou]c$/.test(st) && !change ? st.slice(0, -1) + 'zc' : st.replace(/c$/, 'z').replace(/g$/, 'j').replace(/gu$/, 'g')}a`;
    // En las formas con dos cambios (sentir: siente, sintió; dormir: duerme, durmió) y en pedir (pide, pidió).
    const weak = change === 'iei' || change === 'i' ? stemOf(root, 'i') : change === 'ueu' ? root.replace(/o([^o]*)$/, 'u$1') : root;
    const duc = /duc$/.test(root);
    pret = duc ? `${root.slice(0, -1)}jiste` : `${root}iste`;
    past = duc ? `${root.slice(0, -1)}jo` : uir ? `${root}yó` : `${weak}ió`;
    const sub = duc ? `${root.slice(0, -1)}je` : uir ? `${root}ye` : `${weak}ie`;
    imp = [`${root}ía`, `${sub}ra`, `${sub}se`];
  }
  put(`${pres}s`, pres); put(`${subj}s`, subj); put(pret, past);
  for (const f of imp) put(`${f}s`, f);
  future(noAccents(v));
  command.set(noAccents(pres), subj);
}
function future(st) { put(`${st}ás`, `${st}á`); put(`${st}ías`, `${st}ía`); }

for (const [v, [pres, subj, fut, pret, past, imp]] of Object.entries(IRR)) {
  infinitives.add(noAccents(v));
  if (pres) put(`${pres}s`, pres);
  put(`${subj}s`, subj === 'dé' ? 'dé' : subj); future(fut); put(pret, past);
  if (v === 'dar') { tuForm.delete('dés'); put('des', 'dé'); }
  const old = v === 'ver' ? 'veía' : v === 'ir' ? 'iba' : v === 'ser' ? 'era' : v === 'dar' ? 'daba' : v === 'estar' ? 'estaba' : v === 'andar' ? 'andaba' : /[aeo][eií]r$/.test(v) && !/(poner|hacer|tener)$/.test(v) ? `${v.slice(0, -2)}ía` : `${v.slice(0, -2)}ía`;
  put(`${old}s`, old);
  const s3 = past.replace(/(jo|ló|ó|o|e)$/, (e) => (e === 'jo' ? 'je' : e === 'ló' ? 'lie' : e === 'ó' ? 'e' : e === 'e' ? 'e' : 'ie')).replace(/yie$/, 'ye');
  const sub = v === 'ver' ? 'vie' : v === 'dar' ? 'die' : v === 'ir' || v === 'ser' ? 'fue' : s3;
  put(`${sub}ras`, `${sub}ra`); put(`${sub}ses`, `${sub}se`);
  if (imp) command.set(noAccents(imp), subj);
}
put('eres', 'es');
put('poniste', 'puso'); // error habitual de Firefox
for (const x of VERBS) {
  let [v, change] = x.split(':');
  if (IRR[v]) continue;
  infinitives.add(noAccents(v));
  if (/seguir$/.test(v)) change = 'i';
  regular(v, change);
}
const polite = new Set(command.values()); // imperativos de usted
// Formas que casi siempre son otra cosa.
for (const w of ['eras', 'ases', 'vistes', 'jures']) tuForm.delete(w);
put('eras', 'era');

// Formas de «tú» que también son nombres o adjetivos («pruebas», «cuentas»): solo se cambian si lo anterior indica
// que son verbos.
const AMBIGUOUS = new Set(`cruces peines limites estaciones intereses controles viajes casas cases partes partas giras copias mareas marees mejores mejoras llamas cosas
formas formes programas preguntas facturas informes enteras funciones bajas bajes temas entregas reservas tomas montes montas calles callas cortes
cortas marcas marques vacías consultas presentes presentas bordes bordas avances avisas dudas lances lanzas des visitas pares paras ganas vivas
compras toques tocas pruebas pagas firmas firmes luchas duras dures empujes quejas pases pasas selecciones proporciones cenas llenas drogas cuestiones
cargas cargues recargas descargas notas notes calientes calientas detalles detallas activas dobles doblas juntas juntes vistas presiones presionas
disculpas hinchas tardes tardas cocinas causas causes muestras ajustes ajustas cuentas cuentes completas soportes soportas ayudas reportes reportas
gestiones secas ordenes ordenas guardas tapas rechaces fijas fijes faltas pegas pegues recetas alegres alegras barras barres creces duchas extrañas
viajas agendas escuchas escribas sueltas sueltes tiras tires alcances limpias molestas molestes sales enfoques enfocas miras practicas alzas planchas
publicas vacunas comas cosías andes midas mides vendas donas dones fallas falles pesas peses fines mezclas metas orinas sangres sangras sanas saltas
saltes sacas cierres cumples toses retrases quemas rascas pisas pises usas uses importes importas interesas apuntes embarques gastes gastas cobras
conservas contratas curas nadas quedas raras colmas robes regalas registres reclamas reformas retiras rompas sientas sirvas soples trates tratas
trabas vengas riegas casos crías crias estampas teclas teclees peinas sumas restas marchas señas lavas mandas mudas mudes votas votes echas dejes
llaves enfermas enfermes contactes conectas inicias ingreses indicas`.split(/\s+/));

// ---------- Palabras ----------
const PLAIN = { 'tú': 'usted', ti: 'usted', contigo: 'con usted', tu: 'su', tus: 'sus', tuyo: 'suyo', tuya: 'suya', tuyos: 'suyos', tuyas: 'suyas' };
const BEFORE_VERB = new Set(['tú', 'te', 'no', 'si', 'cuando', 'que', 'donde', 'mientras', 'también', 'siempre', 'nunca', 'aún', 'todavía', 'cuánto', 'cuándo', 'cómo', 'dónde', 'usted']);
const AFTER_VERB = new Set(['el', 'la', 'los', 'las', 'un', 'una', 'algo', 'algún', 'alguna', 'algunos', 'algunas', 'a', 'al', 'con', 'en', 'que', 'mucho', 'muchos', 'mucha', 'tu', 'tus', 'su', 'sus', 'este', 'esta', 'ese', 'esa', 'mi', 'me']);
const OTHER_HEAD = new Set(['puedo', 'podemos', 'puede', 'pueden', 'podría', 'podríamos', 'podrían', 'voy', 'vamos', 'va', 'van', 'iba', 'íbamos', 'iban', 'quiero', 'queremos', 'quería', 'queríamos', 'quisiera', 'necesito', 'necesitamos', 'debo', 'debemos', 'tengo', 'tenemos', 'tiene', 'tienen', 'estoy', 'estamos', 'está', 'están', 'estaba', 'gustaría', 'gustaria', 'intento', 'ayudar', 'ayudarte', 'permite', 'hace', 'pueda', 'puedan', 'quien', 'alguien']);
const REFLEXIVE = new Set('ir sentar levantar acostar recostar vestir desvestir banar duchar lavar quitar mover preocupar quedar sentir mudar mantener relajar acordar olvidar caer despertar dormir cepillar calmar registrar inscribir enfermar resfriar casar quejar marear desmayar acercar alejar concentrar equivocar estirar agachar arrodillar parar volver'.split(' '));

// Pone la tilde en la sílaba fuerte de un imperativo al añadirle un pronombre: «muestre» + «me» -> «muéstreme».
function stress(f) {
  if (/[áéíóú]/.test(f)) return f === 'dé' ? 'de' : f;
  const groups = [...f.matchAll(/(?<![qg])[aeiouü]+|(?<=[qg])u?[aeiou]+/g)];
  if (groups.length < 2) return f;
  const g = groups[groups.length - 2];
  const strong = g[0].search(/[aeo]/);
  let k = strong < 0 ? g[0].length - 1 : strong;
  if (/^u[ei]/.test(g[0]) && /[qg]/.test(f[g.index - 1] || '')) k = 1;
  const at = g.index + k;
  return f.slice(0, at) + 'áéíóú'['aeiou'.indexOf(f[at])] + f.slice(at + 1);
}
// «siéntate» -> «siéntese», «llámanos» -> «llámenos», «dime» -> «dígame».
function commandWith(w, starts) {
  if (PLAIN_WORDS.has(w)) return '';
  const m = /^(.+?)((?:me|te|nos)?(?:lo|la|los|las|le|les)|me|te|nos)$/.exec(noAccents(w));
  if (!m) return '';
  // Se prueban las dos separaciones posibles («dímelo»: di + me + lo).
  for (const [base, cl] of [[m[1], m[2]], [noAccents(w).replace(/(me|te|nos|lo|la|los|las|le|les)$/, ''), (/(me|te|nos|los|las|les|lo|la|le)$/.exec(noAccents(w)) || [''])[0]]]) {
    const u = command.get(base);
    if (!u || !cl) continue;
    const short = /^(di|da|haz|pon|ten)$/.test(base);
    // Sin tilde («llamanos», así lo escribe a veces Firefox) solo vale al empezar una orden.
    if (!short && !/[áéíóú]/.test(w) && !(starts && /^(me|te|nos)$/.test(cl))) continue;
    return stress(u) + cl.replace(/^te/, 'se');
  }
  return '';
}
// Al empezar una frase, estas no son órdenes aunque lo parezcan («Para entender…»).
const NOT_ORDER = new Set(['para', 'como', 'entre', 'sobre', 'sal', 'casa', 'nada', 'causa', 'mejor', 'rara', 'junta', 'viva', 'dura', 'parte']);
// Llamadas de atención: «Oye, …» -> «Oiga, …».
const CALLS = { oye: 'oiga', mira: 'mire', perdona: 'perdone', disculpa: 'disculpe', espera: 'espere', escucha: 'escuche', imagina: 'imagine' };
const PLAIN_WORDS = new Set(['tomate', 'comete', 'promete', 'compromete', 'pésame', 'róbalo']);

const EN_YOU = /\b(you|your|yours|yourself|ya|y'all|you're|you've|you'll|you'd)\b/i;
const EN_ORDER = /(?:^|[.!?;:,]\s*|\b(?:please|and|then|just|so|okay|ok|now|or|but|first|also)\s+)(?:don't\s+|do not\s+)?(take|put|press|click|open|close|call|send|tell|give|show|let|hold|wait|stay|keep|stop|try|turn|make|drink|eat|wash|breathe|look|listen|sit|stand|lie|lay|bend|lift|raise|lower|relax|read|write|sign|fill|bring|go|come|check|enter|type|select|choose|download|install|restart|unplug|plug|connect|disconnect|remove|clean|use|avoid|follow|move|leave|remember|ask|answer|visit|pull|push|touch|place|apply|repeat|speak|talk|say|start|begin|save|scroll|tap|insert|wear|walk|rest|sleep|cut|tighten|loosen|change|replace|describe|explain|confirm|spell|provide|get|schedule|hang|grab|pick|roll|rinse|dry|cover|extend|squeeze|swallow|chew|blow|cough|forget|worry|be|have|see|contact|email|text|charge|run|feel|think|imagine|calm|continue|return|pay|bear|mark|note|adjust|align|thread|lubricate|oil|trim|reset|update|log|sit)\b/i;

const caseLike = (from, to) => (from[0] !== from[0].toLowerCase() ? to[0].toUpperCase() + to.slice(1) : to);

export function formal(es, en = '') {
  if (!es) return es;
  const p = es.split(/([\p{L}\p{M}]+)/u); // impares: palabras; pares: lo que hay entre ellas
  const low = p.map((x, i) => (i % 2 ? x.toLowerCase() : x));
  const you = EN_YOU.test(en), order = EN_ORDER.test(en);
  const isTu = new Array(p.length).fill(false);
  const out = [...p];
  const isOrder = new Array(p.length).fill(false);
  const starts = (i) => i === 1 ? !/[\d@]/.test(p[0]) : /[.,;:!?¡¿"«(—–-]\s*$/.test(p[i - 1]);
  // Dentro de un correo, una dirección web o un código no se toca nada.
  const spans = [...es.matchAll(/\S*(?:[@\d_/]|\p{L}\.\p{L})\S*/gu)].map((m) => [m.index, m.index + m[0].length]);
  const pos = []; for (let i = 0, n = 0; i < p.length; n += p[i].length, i++) pos.push(n);
  const glued = (i) => spans.some(([a, b]) => pos[i] >= a && pos[i] < b);
  for (let i = 1; i < p.length; i += 2) {
    const w = low[i];
    if (!tuForm.has(w) || glued(i)) continue;
    if (p[i] !== w && !starts(i)) continue; // nombre propio
    if (AMBIGUOUS.has(w)) {
      if (!you) continue;
      const prev = p[i - 1].trim() ? '' : low[i - 2] || '';
      const asks = /¿\s*$/.test(p[i - 1]) && AFTER_VERB.has(low[i + 2] || '');
      if (!BEFORE_VERB.has(prev) && !asks) continue;
    }
    isTu[i] = true;
    out[i] = caseLike(p[i], tuForm.get(w));
  }
  // ¿El verbo que manda sobre la palabra i está en «tú»? Busca hacia atrás en la misma parte de la frase.
  const ruledByTu = (i) => {
    for (let j = i - 2, n = 0; j > 0 && n < 6; j -= 2, n++) {
      if (/[.,;:!?¿¡]/.test(p[j + 1])) return null;
      if (isTu[j]) return true;
      if (OTHER_HEAD.has(low[j])) return false;
    }
    return null;
  };
  for (let i = 1; i < p.length; i += 2) {
    const w = low[i];
    if (isTu[i] || glued(i)) continue;
    if (w === 'tu' && isTu[i + 2]) { out[i] = caseLike(p[i], 'usted'); continue; }
    if (Object.hasOwn(PLAIN, w)) { out[i] = caseLike(p[i], PLAIN[w]); continue; }
    if (w === 'te') {
      const clitic = /^(lo|la|los|las)$/.test(low[i + 2] || '');
      out[i] = caseLike(p[i], clitic || isTu[i + 2] ? 'se' : 'le');
      continue;
    }
    // Infinitivo o gerundio con «te»: «ayudarte» -> «ayudarle», «puedes sentarte» -> «puede sentarse».
    let m = /^(.*(?:[aei]r|ír|ár|ér|ándo|iéndo|yéndo))te(lo|la|los|las)?$/.exec(w);
    if (m && (/ndo$/.test(m[1]) || infinitives.has(noAccents(m[1])))) {
      const ruled = ruledByTu(i), root = noAccents(m[1]);
      const self = m[2] || ruled === true || (ruled === null && (REFLEXIVE.has(root) || (root === 'hacer' && low[i + 2] === 'daño')));
      out[i] = caseLike(p[i], `${m[1]}${self ? 'se' : 'le'}${m[2] || ''}`);
      continue;
    }
    if (p[i] !== w && !starts(i)) continue;
    const c = commandWith(w, order && starts(i));
    if (c) { out[i] = caseLike(p[i], c); isOrder[i] = true; continue; }
    if (Object.hasOwn(CALLS, w) && starts(i) && /^\s*[,!]/.test(p[i + 1])) { out[i] = caseLike(p[i], CALLS[w]); continue; }
    // Orden sin pronombre al empezar la frase: «Relaja su brazo» -> «Relaje su brazo». Solo si en inglés era una orden.
    if (!order || !command.has(noAccents(w)) || NOT_ORDER.has(w) || (w !== noAccents(w) && !/[tp](én|ón)$/.test(w))) continue;
    if (/¿[^?]*$/.test(p.slice(0, i).join(''))) continue;
    if (AMBIGUOUS.has(`${w}s`) && !AFTER_VERB.has(low[i + 2] || '')) continue;
    if (starts(i) || (p[i - 1] === ' ' && low[i - 2] === 'y' && ordered(i - 4))) { out[i] = caseLike(p[i], command.get(noAccents(w))); isOrder[i] = true; }
  }
  // ¿Hay otra orden antes, en la misma frase? («Dese la vuelta y doble las rodillas»)
  function ordered(k) {
    for (let j = k; j > 0; j -= 2) {
      if (isOrder[j] || (starts(j) && polite.has(low[j]))) return true;
      if (/[.;!?]/.test(p[j - 1])) break;
    }
    return false;
  }
  return out.join('');
}

// ---------- Datos ----------
const MAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const NUMBER = /\d+(?:[-. ]\d+)*/g; // un teléfono con guiones, puntos o espacios es un solo dato
const digits = (s) => s.replace(/\D/g, '');
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
// Solo se arregla lo que tiene una única explicación: un dato largo (5 cifras o más) que falta en la traducción y
// otro casi igual que sobra en ella.
export function keepData(out, src) {
  if (!out || !src || !/[\d@]/.test(src)) return out;
  let res = out;
  const mails = src.match(MAIL) || [], outMails = res.match(MAIL) || [];
  if (mails.length === 1 && outMails.length === 1 && mails[0].toLowerCase() !== outMails[0].toLowerCase()) res = res.replace(outMails[0], () => mails[0]);
  const bare = (s) => s.replace(MAIL, (m) => ' '.repeat(m.length));
  const want = bare(src).match(NUMBER) || [];
  for (const item of want) {
    const d = digits(item);
    if (d.length < 5 || digits(bare(res)).includes(d)) continue;
    const near = [...bare(res).matchAll(NUMBER)].filter((m) => {
      const x = digits(m[0]);
      return x.length >= 4 && !want.some((o) => digits(o) === x) && distance(d, x) <= Math.min(2, Math.floor(d.length / 4));
    });
    if (near.length === 1) res = res.slice(0, near[0].index) + item + res.slice(near[0].index + near[0][0].length);
  }
  return res;
}

// Los dos retoques, según el idioma del original.
export function polish(out, src, lang) {
  const kept = keepData(out, src);
  return lang === 'en' ? formal(kept, src) : kept;
}

export const _test = { tuForm, command, AMBIGUOUS };
