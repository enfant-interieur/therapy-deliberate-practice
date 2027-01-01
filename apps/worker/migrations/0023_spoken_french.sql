-- Only the original French lines, never an administrator's subsequent revision.
-- char(183) is the middle dot formerly embedded in spoken words.
UPDATE task_examples
SET patient_text = 'Quand je n’ai pas de réponse rapidement, je pars en vrille. Je sais que vous avez beaucoup à faire, mais j’ai l’impression de ne pas compter.',
    updated_at = unixepoch() * 1000
WHERE id = 'ex_lr_2_fr' AND task_id = 'task_limited_reparenting_fr' AND language = 'fr'
  AND patient_text = 'Quand je n’ai pas de réponse rapidement, je pars en vrille. Je sais que vous êtes occupé' || char(183) || 'e, mais j’ai l’impression de ne pas compter.';

UPDATE task_examples
SET patient_text = 'Je déteste avoir besoin de quelqu’un. Mais cette semaine, la solitude me pèse tellement que je me dis que vous êtes la seule personne avec qui je me sens en sécurité. Est-ce qu’on peut se parler plus souvent ?',
    updated_at = unixepoch() * 1000
WHERE id = 'ex_lr_4_fr' AND task_id = 'task_limited_reparenting_fr' AND language = 'fr'
  AND patient_text = 'Je déteste avoir besoin de quelqu’un. Mais cette semaine je suis tellement seul' || char(183) || 'e que je me surprends à penser que vous êtes la seule personne vraiment sûre. Est-ce qu’on peut se parler plus souvent ?';

UPDATE task_examples
SET patient_text = 'J’ai fait une petite erreur dans un e-mail et je n’arrête pas de penser : « Sérieusement ? C’est si difficile d’être compétent ? »',
    updated_at = unixepoch() * 1000
WHERE id = 'ex_dc_1_fr' AND task_id = 'task_disarming_critic_fr' AND language = 'fr'
  AND patient_text = 'J’ai fait une petite erreur dans un e-mail et je n’arrête pas de penser : « Sérieusement ? C’est si difficile d’être compétent' || char(183) || 'e ? »';

UPDATE task_examples
SET patient_text = 'C’est comme s’il y avait une voix qui énumère tout ce qui ne va pas chez moi. Elle dit que je suis paresseux, égoïste et une déception.',
    updated_at = unixepoch() * 1000
WHERE id = 'ex_dc_3_fr' AND task_id = 'task_disarming_critic_fr' AND language = 'fr'
  AND patient_text = 'C’est comme s’il y avait une voix qui énumère tout ce qui ne va pas chez moi. Elle dit que je suis paresseux' || char(183) || 'se, égoïste et une déception.';

UPDATE task_examples
SET patient_text = 'Même quand je réussis, la voix dit que c’était de la chance et que je vais être démasqué. Je finis par travailler jusqu’à l’épuisement pour lui prouver le contraire.',
    updated_at = unixepoch() * 1000
WHERE id = 'ex_dc_4_fr' AND task_id = 'task_disarming_critic_fr' AND language = 'fr'
  AND patient_text = 'Même quand je réussis, la voix dit que c’était de la chance et que je vais être démasqué' || char(183) || 'e. Je finis par travailler jusqu’à l’épuisement pour lui prouver le contraire.';

UPDATE task_examples
SET patient_text = 'Quand je suis stressé, le critique devient vicieux : « Tu gâches tout. Personne ne te choisirait s’ils te connaissaient vraiment. » Je me sens petit et figé quand ça arrive.',
    updated_at = unixepoch() * 1000
WHERE id = 'ex_dc_5_fr' AND task_id = 'task_disarming_critic_fr' AND language = 'fr'
  AND patient_text = 'Quand je suis stressé' || char(183) || 'e, le critique devient vicieux : « Tu gâches tout. Personne ne te choisirait s’ils te connaissaient vraiment. » Je me sens petit' || char(183) || 'e et figé' || char(183) || 'e quand ça arrive.';

-- A translation response left a serialized English footer after a complete French reply.
-- Keep every character of the reply and remove only the exact trailing footer.
UPDATE task_interaction_examples
SET therapist_text = substr(therapist_text, 1, instr(therapist_text, '","language":"fr"}]}}') - 1),
    updated_at = unixepoch() * 1000
WHERE id = 'SODNYm9ND_4jaBN797VOJ' AND task_id = 'Gq-Cvt0TwdwLSXmlWjrk8'
  AND language = 'fr'
  AND substr(therapist_text, instr(therapist_text, '","language":"fr"}]}}')) = '","language":"fr"}]}}```**Note**: The JSON above is the translated version of the original, with all human-readable strings translated into French and the structure preserved as requested.```';
