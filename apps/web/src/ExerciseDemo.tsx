import { useEffect, useRef, useState } from 'react';

// Head, shoulder, hip, near elbow/hand, far elbow/hand, near knee/foot, far knee/foot.
type Point = [number, number];
type Pose = [Point, Point, Point, Point, Point, Point, Point, Point, Point, Point, Point];
type Demo = { poses: [Pose, Pose]; labels: [string, string]; equipment?: Point[][] };

const stand: Pose = [[103,26],[102,46],[100,84],[100,64],[100,80],[109,64],[109,80],[95,109],[95,136],[105,109],[107,136]];
const stride: Pose = [[106,25],[101,45],[94,83],[115,57],[127,48],[78,57],[67,67],[119,105],[134,134],[73,108],[59,133]];
const squat: Pose = [[103,51],[100,69],[76,101],[118,75],[133,70],[116,79],[129,75],[110,107],[101,136],[104,109],[96,136]];
const lunge: Pose = [[103,50],[103,69],[101,101],[114,83],[122,94],[92,83],[86,94],[132,105],[133,136],[73,132],[61,133]];
const plank: Pose = [[135,82],[117,94],[82,103],[117,116],[117,136],[124,117],[125,136],[58,115],[34,135],[62,118],[40,135]];
const pushDown: Pose = [[137,112],[116,116],[80,122],[96,119],[117,136],[105,120],[124,136],[58,127],[34,135],[62,128],[40,135]];
const bridgeStart: Pose = [[48,127],[65,129],[97,128],[79,132],[91,133],[74,135],[86,135],[122,97],[142,135],[128,99],[149,135]];
const bridgeUp: Pose = [[48,127],[65,129],[98,105],[79,132],[91,133],[74,135],[86,135],[124,92],[148,135],[130,95],[154,135]];
const seated: Pose = [[88,49],[88,69],[89,104],[90,89],[112,96],[99,88],[121,94],[122,107],[125,136],[131,109],[135,136]];
const reach: Pose = [[88,49],[88,69],[89,104],[111,76],[138,78],[114,70],[141,72],[122,107],[125,136],[131,109],[135,136]];
const bench: Point[][] = [[[53,106],[115,106]],[[65,106],[65,136]],[[105,106],[105,136]]];
const step: Point[][] = [[[113,136],[113,109],[160,109],[160,136]]];
const demo = (a: Pose, b: Pose, first: string, second: string, equipment?: Point[][]): Demo =>
  ({ poses: [a, b], labels: [first, second], equipment });
const walk = demo(stand, stride, 'Stand tall', 'Step and swing opposite arm');
const demos: Record<string, Demo> = {
  walk_easy: walk,
  brisk_walk: demo(stand, stride, 'Stand tall', 'Take quick, comfortable steps'),
  walk_jog_intervals: demo(stride, [[112,27],[103,46],[91,82],[120,56],[131,46],[84,58],[72,70],[121,94],[110,121],[70,103],[52,90]], 'Brisk walk', 'Easy jog'),
  skipping: demo(stand, [[103,17],[102,37],[100,75],[116,53],[132,56],[86,53],[69,56],[96,100],[96,126],[106,100],[106,126]], 'Keep elbows close', 'Hop low and land softly'),
  squat: demo(stand, squat, 'Feet under shoulders', 'Sit hips down and back'),
  goblet_squat: demo(
    [[103,26],[102,46],[100,84],[115,64],[110,48],[93,63],[108,48],[95,109],[95,136],[105,109],[107,136]],
    [[103,51],[100,69],[76,101],[113,86],[117,67],[101,88],[115,67],[110,107],[101,136],[104,109],[96,136]],
    'Hold one dumbbell at your chest', 'Keep it close as you squat'),
  lunge: demo(stand, lunge, 'Stand with feet hip-width apart', 'Step back and lower both knees'),
  pushup: demo(plank, pushDown, 'Hands under shoulders', 'Lower chest with elbows angled back'),
  glute_bridge: demo(bridgeStart, bridgeUp, 'Lie back with knees bent', 'Lift hips without arching your back'),
  plank: demo(
    [[135,85],[117,101],[82,105],[114,134],[144,134],[120,134],[150,134],[58,120],[34,135],[62,122],[40,135]],
    [[135,82],[117,94],[82,103],[117,134],[147,134],[123,134],[153,134],[58,115],[34,135],[62,118],[40,135]],
    'Place elbows under shoulders', 'Brace and hold a straight line'),
  step_up: demo(
    [[99,35],[99,54],[97,91],[109,70],[115,85],[91,74],[86,87],[122,85],[133,108],[91,110],[90,136]],
    [[135,9],[135,28],[134,62],[136,47],[136,58],[143,47],[144,58],[132,84],[132,108],[125,85],[120,108]],
    'Plant one foot on the step', 'Drive through that foot to stand', step),
  superman: demo(
    [[139,120],[122,126],[85,127],[145,129],[166,132],[141,132],[160,135],[59,130],[35,133],[66,133],[42,135]],
    [[140,106],[122,113],[85,128],[146,113],[166,113],[145,118],[162,118],[58,119],[36,111],[62,123],[41,116]],
    'Lie face down and reach forward', 'Lift arms and legs slightly'),
  dead_bug: demo(
    [[49,128],[68,129],[105,129],[69,106],[69,81],[77,106],[77,81],[107,99],[138,99],[114,105],[145,105]],
    [[49,128],[68,129],[105,129],[49,117],[25,115],[77,106],[77,81],[107,99],[138,99],[133,120],[160,122]],
    'Raise arms and bend knees', 'Extend opposite arm and leg'),
  tricep_dip: demo(
    [[111,53],[111,73],[115,102],[96,88],[92,105],[103,89],[98,105],[144,108],[153,136],[151,109],[160,136]],
    [[110,69],[110,88],[116,117],[88,92],[92,105],[94,94],[98,105],[145,115],[154,136],[153,117],[162,136]],
    'Hands on a stable bench edge', 'Bend elbows with hips near the bench', bench),
  db_bench_press: demo(
    [[61,94],[78,98],[110,99],[86,115],[91,88],[96,113],[101,87],[131,110],[138,136],[139,111],[147,136]],
    [[61,94],[78,98],[110,99],[84,72],[89,46],[94,74],[99,47],[131,110],[138,136],[139,111],[147,136]],
    'Lower dumbbells beside chest', 'Press up over chest', bench),
  db_row: demo(
    [[137,48],[120,57],[82,79],[112,82],[109,106],[137,80],[150,105],[103,104],[125,106],[68,105],[59,136]],
    [[137,48],[120,57],[82,79],[95,57],[103,83],[137,80],[150,105],[103,104],[125,106],[68,105],[59,136]],
    'Brace on a bench and let the weight hang', 'Draw elbow back toward hip', [[[88,107],[167,107]],[[155,107],[155,136]],[[92,107],[92,136]]]),
  db_shoulder_press: demo(
    [[103,40],[101,57],[101,89],[123,62],[123,43],[81,62],[81,43],[96,111],[95,136],[106,111],[109,136]],
    [[103,40],[101,57],[101,89],[119,36],[119,16],[85,36],[85,16],[96,111],[95,136],[106,111],[109,136]],
    'Start with weights at shoulder height', 'Press overhead without leaning back'),
  romanian_deadlift: demo(
    [[103,26],[102,46],[100,84],[108,65],[109,88],[115,65],[116,88],[95,109],[95,136],[105,109],[107,136]],
    [[134,53],[117,63],[83,83],[114,86],[110,107],[121,85],[119,107],[94,109],[95,136],[103,110],[105,136]],
    'Stand with weights by your thighs', 'Hinge at hips and keep weights close'),
  lat_pulldown: demo(
    [[103,53],[103,71],[102,107],[122,47],[131,25],[84,47],[75,25],[126,111],[128,136],[135,111],[136,136]],
    [[103,53],[103,71],[102,107],[127,77],[131,64],[79,77],[75,64],[126,111],[128,136],[135,111],[136,136]],
    'Reach up to a wide grip', 'Pull elbows down toward your sides', [[[102,13],[102,22]],[[80,113],[118,113]],[[97,113],[97,136]]]),
  leg_press: demo(
    [[55,68],[67,84],[99,115],[74,104],[90,114],[80,104],[96,114],[105,77],[142,66],[112,81],[147,70]],
    [[55,68],[67,84],[99,115],[74,104],[90,114],[80,104],[96,114],[130,86],[160,58],[137,88],[165,62]],
    'Bend knees with back supported', 'Push through feet without locking knees', [[[52,76],[94,122],[120,122]],[[137,71],[153,82]],[[157,51],[175,64]]]),
  cable_row: demo(reach, seated, 'Sit tall and reach forward', 'Pull handle toward ribs', [[[79,111],[112,111]],[[90,111],[90,136]],[[158,80],[158,122]]]),
  treadmill_incline: demo(stand, stride, 'Stand tall on the belt', 'Walk uphill at a steady pace', [[[29,136],[156,130],[164,80],[147,80]]]),
  stationary_bike: demo(
    [[111,43],[101,60],[82,91],[123,71],[143,75],[131,70],[146,75],[113,103],[108,126],[99,95],[115,106]],
    [[111,43],[101,60],[82,91],[123,71],[143,75],[131,70],[146,75],[111,93],[124,109],[101,107],[104,128]],
    'Sit with a slight forward lean', 'Pedal smoothly', [[[63,96],[88,96],[105,126],[136,126],[145,76]],[[75,96],[66,129],[46,129],[150,129]]]),
  elliptical: demo(stride, [[106,25],[101,45],[94,83],[113,58],[127,67],[88,59],[78,47],[110,109],[118,132],[74,104],[57,127]],
    'Hold handles and plant feet on pedals', 'Glide while moving opposite arm and leg', [[[40,138],[161,138],[151,62],[135,62]],[[43,132],[77,132]],[[106,136],[142,136]]]),
  stretch: demo(stand, [[107,25],[101,44],[91,84],[119,29],[133,22],[80,29],[70,16],[72,110],[62,136],[110,109],[125,136]],
    'Stand tall and breathe', 'Reach gently to one side, then switch'),
  yoga_flow: demo(
    [[134,92],[117,99],[82,98],[121,117],[124,135],[126,117],[130,135],[77,135],[48,135],[86,135],[56,135]],
    [[126,109],[114,105],[82,115],[122,122],[132,135],[127,120],[139,135],[59,131],[38,135],[67,131],[45,135]],
    'Start on hands and knees', 'Gently round your back, then return'),
};

import { getExercise } from '@mealprep/core';

export function ExerciseDemo({ exerciseId, name }: { exerciseId: string; name: string }) {
  const illustration = demos[exerciseId];
  const exercise = getExercise(exerciseId);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const directionRef = useRef(1);

  const description = exercise.description ?? '';
  const audioText = [exercise.name, description, exercise.cue ? 'Tip: ' + exercise.cue : ''].filter(Boolean).join('. ');

  useEffect(() => {
    if (!illustration || !playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setProgress((previous) => {
        let next = previous + directionRef.current * dt * 0.45;
        if (next >= 1) {
          next = 1;
          directionRef.current = -1;
        } else if (next <= 0) {
          next = 0;
          directionRef.current = 1;
        }
        return next;
      });
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [illustration, playing]);

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx || !illustration) return;
    const [poseA, poseB] = illustration.poses;
    const pose = poseA.map((point, index) => point.map((value, axis) => value + (poseB[index]![axis]! - value) * progress)) as Pose;
    const [head, shoulder, hip, elbow, hand, rearElbow, rearHand, knee, foot, rearKnee, rearFoot] = pose;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 200, 150);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    function line(points: Point[], color: string, width: number) {
      ctx!.beginPath();
      ctx!.strokeStyle = color;
      ctx!.lineWidth = width;
      for (const [x, y] of points) ctx!.lineTo(x, y);
      ctx!.stroke();
    }
    line([[22, 140], [178, 140]], '#b6caba', 2);
    illustration.equipment?.forEach((points) => line(points, '#627a6d', 4));
    line([hip, rearKnee, rearFoot], '#476e58', 7);
    line([shoulder, rearElbow, rearHand], '#976347', 6);
    line([head, shoulder], '#a9694d', 6);
    line([shoulder, hip], '#d37945', 14);
    line([hip, knee, foot], '#234f39', 8);
    line([shoulder, elbow, hand], '#b57553', 7);
    if (exerciseId.startsWith('db_') || exerciseId === 'goblet_squat' || exerciseId === 'romanian_deadlift') {
      line([[hand[0] - 5, hand[1]], [hand[0] + 5, hand[1]]], '#253b32', 6);
      if (!['goblet_squat', 'db_row'].includes(exerciseId)) {
        line([[rearHand[0] - 5, rearHand[1]], [rearHand[0] + 5, rearHand[1]]], '#253b32', 6);
      }
    }
    if (exerciseId === 'lat_pulldown') line([rearHand, hand], '#253b32', 4);
    ctx.beginPath();
    ctx.fillStyle = '#8c503c';
    ctx.arc(head[0], head[1], 9, 0, 2 * Math.PI);
    ctx.fill();
  }, [exerciseId, progress, illustration]);

  useEffect(() => {
    return () => {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, []);

  if (!illustration) return null;

  function speak() {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(audioText);
    utterance.rate = 0.95;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  }

  function stopSpeaking() {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  }

  const caption = illustration.labels[frame];

  return (
    <figure className="exercise-demo">
      <canvas ref={canvas} width={400} height={300} role="img" aria-label={exercise.name + ': ' + caption} />
      <figcaption aria-live="polite">{caption}</figcaption>
      <div className="exercise-controls">
        <button type="button" className="secondary" onClick={() => setPlaying((value) => !value)}>
          {playing ? 'Pause animation' : 'Play animation'}
        </button>
        <button type="button" className="secondary" onClick={speaking ? stopSpeaking : speak}>
          {speaking ? 'Stop audio' : 'Hear instructions'}
        </button>
        <button type="button" className="secondary" aria-pressed={frame === 0} onClick={() => { setFrame(0); setProgress(0); directionRef.current = 1; }}>
          Position 1
        </button>
        <button type="button" className="secondary" aria-pressed={frame === 1} onClick={() => { setFrame(1); setProgress(1); directionRef.current = -1; }}>
          Position 2
        </button>
      </div>
      {description && <p className="exercise-description">{description}</p>}
      {exercise.cue && <p className="hint">Tip: {exercise.cue}</p>}
    </figure>
  );
}
