-- Les leçons sont écrites dans l'application : leur travail et son résultat ne servent plus.
DELETE FROM jobs WHERE kind = 'lecons';
DELETE FROM advice WHERE kind = 'lecons';
