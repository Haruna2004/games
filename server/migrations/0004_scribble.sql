-- Patchwords is called Scribble now: its counts and notes move with it.
UPDATE stats SET game = 'scribble' WHERE game = 'patchwords';
UPDATE feedback SET page = 'scribble' WHERE page = 'patchwords';
