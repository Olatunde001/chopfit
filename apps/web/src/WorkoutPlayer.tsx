import { useEffect, useRef, useState } from 'react';
import type { PlannedSession } from '@mealprep/core';
import { ExerciseDemo } from './ExerciseDemo.tsx';

const REST_SECONDS = 60;

function stopTimerVoice() {
  window.speechSynthesis?.cancel();
}

function speakTimer(text: string) {
  if (!window.speechSynthesis || typeof SpeechSynthesisUtterance !== 'function') return;
  // Drop unfinished speech so a slow voice never reads a stale countdown.
  stopTimerVoice();
  const cue = new SpeechSynthesisUtterance(text);
  cue.rate = 1.1;
  window.speechSynthesis.speak(cue);
}

export function WorkoutPlayer({ session, onClose, onComplete }: {
  session: PlannedSession;
  onClose: () => void;
  onComplete: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const lastSpokenSecond = useRef<number | null>(null);
  const [exerciseIndex, setExerciseIndex] = useState(0);
  const [setNumber, setSetNumber] = useState(1);
  const [resting, setResting] = useState(false);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [pausedSeconds, setPausedSeconds] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [confirmExit, setConfirmExit] = useState(false);
  const [finished, setFinished] = useState(false);

  const exercise = session.blocks[exerciseIndex]!;
  const { effort } = exercise;
  const setBased = effort.type !== 'timed';
  const lastSet = effort.type === 'timed' || setNumber === effort.sets;
  const seconds = resting ? REST_SECONDS : effort.type === 'reps' ? null : effort.seconds;
  const remaining = deadline === null
    ? pausedSeconds ?? seconds
    : Math.max(0, Math.ceil((deadline - now) / 1000));
  const running = deadline !== null && remaining !== 0;

  useEffect(() => {
    dialog.current?.showModal();
    return stopTimerVoice;
  }, []);

  useEffect(() => {
    if (!running || deadline === null) return;
    const refresh = () => {
      const current = Date.now();
      const secondsLeft = Math.max(0, Math.ceil((deadline - current) / 1000));
      setNow(current);
      if (secondsLeft <= 10 && lastSpokenSecond.current !== secondsLeft) {
        lastSpokenSecond.current = secondsLeft;
        speakTimer(secondsLeft === 0
          ? (resting ? 'Rest complete.' : 'Time is up.')
          : secondsLeft === 10 ? '10 seconds remaining.' : String(secondsLeft));
      }
    };
    const interval = window.setInterval(refresh, 250);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [deadline, resting, running]);

  useEffect(() => {
    heading.current?.focus();
  }, [exerciseIndex, setNumber, resting, finished, confirmExit]);

  function clearTimer() {
    stopTimerVoice();
    lastSpokenSecond.current = null;
    setDeadline(null);
    setPausedSeconds(null);
  }

  function advance() {
    clearTimer();
    if (resting) {
      setResting(false);
      setSetNumber(setNumber + 1);
    } else if (!lastSet) {
      setResting(true);
    } else if (exerciseIndex + 1 === session.blocks.length) {
      setFinished(true);
    } else {
      setExerciseIndex(exerciseIndex + 1);
      setSetNumber(1);
    }
  }

  function pause() {
    if (deadline === null) return;
    stopTimerVoice();
    setPausedSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    setDeadline(null);
  }

  function toggleTimer() {
    if (remaining === null || remaining === 0) return;
    if (running) {
      pause();
    } else {
      const resumed = pausedSeconds !== null;
      const start = Date.now();
      setNow(start);
      setDeadline(start + remaining * 1000);
      lastSpokenSecond.current = remaining <= 10 ? remaining : null;
      const timerLabel = resting ? 'Rest timer' : 'Timer';
      const announcement = remaining <= 10
        ? `${timerLabel} ${resumed ? 'resumed' : 'started'}. ${remaining} ${remaining === 1 ? 'second' : 'seconds'} remaining.`
        : resumed ? 'Timer resumed.' : resting ? 'Rest starts now.' : 'Timer started.';
      speakTimer(announcement);
    }
  }

  function requestExit() {
    pause();
    setConfirmExit(true);
  }

  return (
    <dialog
      ref={dialog}
      className="workout-player card"
      aria-labelledby="workout-player-title"
      onClose={onClose}
      onCancel={(event) => { event.preventDefault(); requestExit(); }}
    >
      {confirmExit ? (
        <>
          <h2 tabIndex={-1} ref={heading} id="workout-player-title">End this workout?</h2>
          <p>Your progress in this session will be cleared.</p>
          <div className="workout-controls">
            <button type="button" className="secondary" onClick={() => dialog.current?.close()}>End workout</button>
            <button type="button" className="primary" onClick={() => setConfirmExit(false)}>Keep going</button>
          </div>
        </>
      ) : finished ? (
        <>
          <h2 tabIndex={-1} ref={heading} id="workout-player-title">Workout finished</h2>
          <p>Save {session.name} to your workout log.</p>
          <button type="button" className="primary" onClick={() => { onComplete(); dialog.current?.close(); }}>Save workout</button>
          <button type="button" className="secondary" onClick={requestExit}>Exit without saving</button>
        </>
      ) : (
        <>
          <div className="workout-player-header">
            <p className="hint">{session.name} · Exercise {exerciseIndex + 1} of {session.blocks.length}</p>
            <button type="button" className="link-plain" onClick={requestExit}>End workout</button>
          </div>
          <progress aria-label="Exercises completed" value={exerciseIndex} max={session.blocks.length} />
          <h2 tabIndex={-1} ref={heading} id="workout-player-title">{resting ? 'Rest between sets' : exercise.name}</h2>
          {!resting && (
            <ExerciseDemo key={exerciseIndex} exerciseId={exercise.exerciseId} name={exercise.name} />
          )}
          {setBased && <p>{resting ? `Up next: set ${setNumber + 1} of ${effort.sets}` : `Set ${setNumber} of ${effort.sets}`}</p>}
          {effort.type === 'reps' && !resting && (
            <>
              <p className="workout-timer">{effort.reps} reps</p>
              <p className="hint">About {exercise.minutes} min for all sets, including rest</p>
            </>
          )}
          {remaining !== null && (
            <>
              <div className="workout-timer" role="timer" aria-label="Time remaining">
                {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}
              </div>
              <p role="status" className="hint">{remaining === 0 ? 'Time is up.' : ''}</p>
            </>
          )}
          <div className="workout-controls">
            {remaining !== null && remaining > 0 && (
              <button type="button" className="primary" onClick={toggleTimer}>
                {running ? 'Pause timer' : pausedSeconds !== null ? 'Resume timer' : 'Start timer'}
              </button>
            )}
            <button type="button" className={remaining === null || remaining === 0 ? 'primary' : 'secondary'} onClick={advance}>
              {resting ? 'Next set' : !lastSet ? 'Finish set' : exerciseIndex + 1 === session.blocks.length ? 'Finish workout' : 'Next exercise'}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
