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
