const en = {
  worldLabel: 'The world, seen from above. Drag to move, scroll to zoom, click a creature to study it.',
  controls: 'Controls', speed: 'Speed', close: 'Close', zoomIn: 'Zoom in', zoomOut: 'Zoom out',
  herbivores: 'Herbivores', carnivores: 'Carnivores', elapsed: 'Elapsed',
  charts: 'Charts', newWorld: 'New world', share: 'Share', play: 'Play', pause: 'Pause',
  food: 'Feed', drought: 'Drought', species: 'New species',
  seed: 'Seed', random: 'Random', fertility: 'Fertility', mutation: 'Mutations', create: 'Create this world',
  openFile: 'Open a saved world', openFileNote: 'You can also pick up a world saved as a file.',
  shareNote: 'This link replays your world up to this exact moment, with everything you did to it.',
  link: 'Link to this world', copy: 'Copy the link', copied: 'Link copied',
  replayShort: 'Opening it takes about {s} s of replay on a computer like yours.',
  replayLong: 'Opening it would take about {s} s of replay. For a world this old, a file is better: it opens at once.',
  saveFile: 'Save as a file', fileNote: 'The file holds the whole world and opens without replay.',
  energy: 'Energy', follow: 'Follow', ancestors: 'Ancestors', count: 'Number',
  meanNote: 'The mark on each bar is the average of the living.',
  size: 'Size', speedGene: 'Speed', vision: 'Vision', diet: 'Diet', fecundity: 'Young per litter', hue: 'Colour',
  founder: 'One of the first of its kind: it has no ancestors here.',
  lineage: 'Generation {n}. From its founder to itself:', gen: 'gen. {n}',
  state0: 'Wandering', state1: 'Grazing', state2: 'Hunting', state3: 'Fleeing', state4: 'Digesting',
  age: '{state}, {s} s old', dead: 'It has died.',
  placeSpecies: 'Shape it, then click in the world to release it. Escape to stop.',
  placeFood: 'Click in the world to grow food there. Escape to stop.',
  droughtStarted: 'Nothing grows for 30 seconds.',
  extinct: 'Nobody is left. Introduce a species, or create a new world.',
  replaying: 'Replaying the shared world: {p}%, about {s} s left', cancelReplay: 'Start a new world instead',
  sameWorld: 'This is exactly the world that was shared with you.',
  otherWorld: 'This browser replayed the world a little differently. It is not exactly the one that was shared.',
  damaged: 'This world cannot be opened: the link or file is incomplete.',
  format: 'This world was saved by another version of the site and cannot be opened here.',
  rules: 'The rules of nature have changed since this world was shared, so it cannot be replayed. Here is a new one.',
  noWebgl: 'This browser cannot display the world: it needs WebGL2.',
  failed: 'Something went wrong: {m}', exportCsv: 'Export the data (CSV)', otherLanguage: 'Français',
  g0: 'Phytophilus', g1: 'Pantophagus', g2: 'Raptor', e0: 'minutus', e1: 'grandis', e2: 'velox', e3: 'lentus', e4: 'oculatus', e5: 'fecundus', e6: 'vulgaris',
};

export type Key = keyof typeof en;

const fr: Record<Key, string> = {
  ...en,
  worldLabel: 'Le monde vu du dessus. Glissez pour vous déplacer, défilez pour zoomer, cliquez sur une créature pour l’étudier.',
  controls: 'Commandes', speed: 'Vitesse', close: 'Fermer', zoomIn: 'Zoomer', zoomOut: 'Dézoomer',
  herbivores: 'Herbivores', carnivores: 'Carnivores', elapsed: 'Durée',
  charts: 'Courbes', newWorld: 'Nouveau monde', share: 'Partager', play: 'Lecture', pause: 'Pause',
  food: 'Nourrir', drought: 'Sécheresse', species: 'Nouvelle espèce',
  seed: 'Graine', random: 'Au hasard', fertility: 'Fertilité', mutation: 'Mutations', create: 'Créer ce monde',
  openFile: 'Ouvrir un monde enregistré', openFileNote: 'Vous pouvez aussi reprendre un monde enregistré dans un fichier.',
  shareNote: 'Ce lien rejoue votre monde jusqu’à cet instant précis, avec tout ce que vous y avez fait.',
  link: 'Lien vers ce monde', copy: 'Copier le lien', copied: 'Lien copié',
  replayShort: 'L’ouvrir demande environ {s} s de calcul sur un ordinateur comme le vôtre.',
  replayLong: 'L’ouvrir demanderait environ {s} s de calcul. Pour un monde aussi ancien, préférez le fichier : il s’ouvre aussitôt.',
  saveFile: 'Enregistrer dans un fichier', fileNote: 'Le fichier contient le monde entier et s’ouvre sans rien rejouer.',
  energy: 'Énergie', follow: 'Suivre', ancestors: 'Ancêtres', count: 'Nombre',
  meanNote: 'Le repère sur chaque barre est la moyenne des vivants.',
  size: 'Taille', speedGene: 'Vitesse', vision: 'Vision', diet: 'Régime', fecundity: 'Petits par portée', hue: 'Couleur',
  founder: 'C’est l’une des premières de son espèce : elle n’a pas d’ancêtre ici.',
  lineage: 'Génération {n}. De sa fondatrice jusqu’à elle :', gen: 'gén. {n}',
  state0: 'Se promène', state1: 'Broute', state2: 'Chasse', state3: 'Fuit', state4: 'Digère',
  age: '{state}, âge : {s} s', dead: 'Elle est morte.',
  placeSpecies: 'Façonnez-la, puis cliquez dans le monde pour la relâcher. Échap pour arrêter.',
  placeFood: 'Cliquez dans le monde pour y faire pousser de la nourriture. Échap pour arrêter.',
  droughtStarted: 'Plus rien ne pousse pendant 30 secondes.',
  extinct: 'Il n’y a plus personne. Introduisez une espèce, ou créez un nouveau monde.',
  replaying: 'Le monde partagé se rejoue : {p} %, encore {s} s environ', cancelReplay: 'Lancer plutôt un nouveau monde',
  sameWorld: 'C’est exactement le monde qu’on a partagé avec vous.',
  otherWorld: 'Ce navigateur a rejoué le monde un peu différemment. Ce n’est pas exactement celui qui a été partagé.',
  damaged: 'Ce monde ne peut pas s’ouvrir : le lien ou le fichier est incomplet.',
  format: 'Ce monde vient d’une autre version du site et ne peut pas s’ouvrir ici.',
  rules: 'Les règles de la nature ont changé depuis le partage de ce monde, il ne peut plus être rejoué. En voici un nouveau.',
  noWebgl: 'Ce navigateur ne peut pas afficher le monde : il lui faut WebGL2.',
  failed: 'Un problème est survenu : {m}', exportCsv: 'Exporter les données (CSV)', otherLanguage: 'English',
};

export type Language = 'en' | 'fr';
let language: Language = 'en';
try {
  const saved = localStorage.getItem('language');
  language = (saved ?? navigator.language).startsWith('fr') ? 'fr' : 'en';
} catch {
  // Storage can be blocked: the browser's language is still a good guess.
  language = navigator.language.startsWith('fr') ? 'fr' : 'en';
}

export const currentLanguage = (): Language => language;

export function t(key: Key, values: Record<string, string | number> = {}): string {
  return (language === 'fr' ? fr : en)[key].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''));
}

export function formatNumber(value: number, digits = 0): string {
  return value.toLocaleString(language, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Writes every fixed text of the page in the current language. */
export function translatePage(): void {
  document.documentElement.lang = language;
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = t(el.dataset.i18n as Key);
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n-label]')) {
    el.setAttribute('aria-label', t(el.dataset.i18nLabel as Key));
  }
}

export function toggleLanguage(): void {
  language = language === 'fr' ? 'en' : 'fr';
  try {
    localStorage.setItem('language', language);
  } catch {
    // Not remembered, but still switched.
  }
}
