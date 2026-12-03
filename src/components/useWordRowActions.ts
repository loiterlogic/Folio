import { useCallback, useState } from 'react';
import type { UserPreferences, WordItem } from '../types/vocab';
import { speakWord } from '../utils/speech';
import { MAX_FAMILIARITY, MIN_FAMILIARITY } from '../utils/studyEngine';

type ChangeFamiliarity = (wordId: string, update: (current: number) => number) => void;

export function useWordRowActions(
  { accent, speechRate }: Pick<UserPreferences, 'accent' | 'speechRate'>,
  changeFamiliarity: ChangeFamiliarity,
  pronounceOnReveal = false,
) {
  const [revealedIds, setRevealedIds] = useState(() => new Set<string>());
  const [openSwipeWordId, setOpenSwipeWordId] = useState<string | null>(null);

  const toggleMeaning = useCallback((word: WordItem, isRevealed: boolean) => {
    setOpenSwipeWordId(null);
    setRevealedIds((previous) => {
      const next = new Set(previous);
      if (isRevealed) next.delete(word.id);
      else next.add(word.id);
      return next;
    });
    if (pronounceOnReveal && !isRevealed) {
      speakWord(word.word, { accent, rate: speechRate });
    }
  }, [accent, speechRate, pronounceOnReveal]);

  const pronounce = useCallback((word: WordItem, revealed: boolean) => {
    setOpenSwipeWordId(null);
    speakWord(word.word, { accent, rate: speechRate });
    if (revealed) changeFamiliarity(word.id, (current) => Math.min(MAX_FAMILIARITY, current + 1));
  }, [accent, speechRate, changeFamiliarity]);

  const master = useCallback((wordId: string) => {
    changeFamiliarity(wordId, () => MAX_FAMILIARITY);
  }, [changeFamiliarity]);

  const decrement = useCallback((wordId: string) => {
    changeFamiliarity(wordId, (current) => Math.max(MIN_FAMILIARITY, current - 1));
  }, [changeFamiliarity]);

  return {
    revealedIds,
    setRevealedIds,
    openSwipeWordId,
    setOpenSwipeWordId,
    toggleMeaning,
    pronounce,
    master,
    decrement,
  };
}
