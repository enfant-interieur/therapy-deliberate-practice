// Original synthetic examples for the public rehearsal, local reviewer and film export.
// The practice website continues to use the assigned patient bank.
import { line } from "./demo-line.mjs";
export const examples = {
  violet: {
    en: line,
    fr: "J’en demande peut-être trop. J’ai l’impression de passer mon temps à essayer de faire plaisir à tout le monde. Mais je n’y arrive jamais. Parfois, j’ai juste envie d’un peu de calme.",
  },
  malik: {
    en: "My daughter asked me why I never rest. I didn't know what to say. I mean, I had the whole afternoon to myself, and I still went back to work.",
    fr: "Ma fille m’a demandé pourquoi je ne me reposais jamais. Je n’ai pas su quoi lui répondre. J’avais tout l’après-midi pour moi, et je suis quand même retourné travailler.",
  },
  elise: {
    en: "Some mornings, I still make enough tea for two. I take both cups to the table. And for a second, I forget that I'm the only one there.",
    fr: "Certains matins, je prépare encore du thé pour deux. Je pose les deux tasses sur la table. Et pendant une seconde, j’oublie que je suis toute seule.",
  },
  kenji: {
    en: "I wrote the message. I just couldn't send it. Every time I looked at it, I thought of another way he might take it. So I deleted the whole thing.",
    fr: "J’avais écrit le message. Je n’arrivais pas à l’envoyer. Chaque fois que je le relisais, je me demandais comment il allait le prendre. Alors j’ai tout effacé.",
  },
  nadia: {
    en: "Yesterday I put my phone away and sat here for an hour. It felt good at first. Then I started wondering if anyone would even notice I was gone.",
    fr: "Hier, j’ai rangé mon téléphone et je suis restée ici pendant une heure. Au début, ça m’a fait du bien. Puis je me suis demandé si mon absence se remarquerait.",
  },
  rafael: {
    en: "I think I'd like to talk about my brother today. I've been putting it off. We used to call each other every Sunday, and now I can't remember the last time we spoke.",
    fr: "J’aimerais parler de mon frère aujourd’hui. Ça fait un moment que je repousse cette conversation. Avant, on s’appelait tous les dimanches. Je ne sais même plus quand on s’est parlé pour la dernière fois.",
  },
};

export const excerpts = {
  violet: {
    room: "office",
    text: "I keep saying I'm fine, even when I'm not.",
    cut: 1.45,
    view: "close",
  },
  malik: {
    room: "meadow",
    text: "My daughter asked me why I never rest. I didn't know what to say.",
    cut: 1.83,
    view: "dialogue",
  },
  elise: {
    room: "grove",
    text: "Some mornings, I still make enough tea for two.",
    cut: 1.55,
    view: "close",
  },
  kenji: {
    room: "oak",
    text: "I wrote the message. I just couldn't send it.",
    cut: 1.59,
    view: "medium",
  },
  nadia: {
    room: "bench",
    text: "Yesterday I put my phone away and sat here for an hour.",
    cut: 1.72,
    view: "close",
  },
  rafael: {
    room: "ritual",
    text: "I think I'd like to talk about my brother today.",
    cut: 1.82,
    view: "close",
  },
};

// Fixed continuations. Never derived from a learner's draft.
export const followUps = {
  violet: {
    en: "Last night, I almost said no to dinner. Then I saw the look on my mother's face. And I heard myself say yes, before she'd even said a word.",
    fr: "Hier soir, j’ai failli dire non pour le dîner. Puis j’ai vu le regard de ma mère. Et je me suis entendue dire oui, avant même qu’elle ouvre la bouche.",
  },
  malik: {
    en: "I was about to tell her I work so hard for her. But she was standing there with a deck of cards. She just wanted me to play a game.",
    fr: "J’allais lui dire que si je travaille autant, c’est pour elle. Mais elle était là, un paquet de cartes à la main. Elle voulait juste faire une partie avec moi.",
  },
  elise: {
    en: "Sometimes I put the other cup away. This morning, I left it there until the tea went cold. I couldn't quite bring myself to move it.",
    fr: "Parfois, je range l’autre tasse. Ce matin, je l’ai laissée là jusqu’à ce que le thé soit froid. Je n’arrivais pas à l’enlever.",
  },
  kenji: {
    en: "The funny thing is, I knew exactly what I wanted to say. I miss you. Just those three words. And somehow that felt like too much.",
    fr: "Le plus drôle, c’est que je savais exactement ce que je voulais dire. Tu me manques. Juste ces trois mots. Et pourtant, ça me paraissait trop.",
  },
  nadia: {
    en: "I wasn't waiting for a dozen messages. I was hoping for one from my sister. Even a photo of her dog would have been enough.",
    fr: "Je n’attendais pas une dizaine de messages. J’en espérais un de ma sœur. Même une photo de son chien, ça m’aurait suffi.",
  },
  rafael: {
    en: "We never talked about anything important. He'd tell me what he was making for lunch. I think that's the part I miss, knowing little things like that.",
    fr: "On ne parlait jamais de choses importantes. Il me racontait ce qu’il préparait pour le déjeuner. Je crois que c’est ça qui me manque, connaître ces petits détails.",
  },
};
