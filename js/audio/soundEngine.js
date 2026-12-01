// Waveform, start/end frequency (Hz), duration (s), relative level.
const voices = {
  ball_ball:['triangle',2450,1240,0.085,0.33], lock_ball:['sine',720,350,0.18,0.27],
  multiball_start:['sawtooth',180,820,0.38,0.22], flipper_up:['noise',2100,850,0.045,0.28], flipper_down:['noise',1200,520,0.065,0.21],
  plunger_pull:['triangle',85,195,0.29,0.18], plunger_launch:['sawtooth',430,66,0.18,0.22],
  bumper:['sine',430,145,0.13,0.42], rollover:['sine',523,523,0.18,0.34],
  slingshot:['triangle',640,122,0.10,0.34], target:['noise',2600,480,0.095,0.38],
  kickback:['sawtooth',240,1000,0.16,0.18], shield_on:['sine',280,1120,0.22,0.28],
  wormhole_enter:['sine',148,48,0.65,0.42], wormhole_eject:['triangle',140,810,0.20,0.28],
  ramp_enter:['triangle',205,630,0.3,0.23], ramp_exit:['sine',510,1020,0.24,0.28],
  ramp_rollback:['triangle',330,165,0.24,0.22], tilt_warning:['square',260,260,0.14,0.13],
  tilt:['sawtooth',180,41,0.46,0.23], drain:['sine',380,65,0.43,0.40],
  ball_save:['triangle',280,560,0.22,0.26], fuel:['sine',350,700,0.14,0.20]
};
const chords = {mission_complete:[392,494,587], promotion:[523,659,784,1046]};

export class SoundEngine {
  volume = 0.55;
  muted = false;
  async unlock() {
    try {
      if (!this.context) {
        const ctx = this.context = new AudioContext();
        this.gain = ctx.createGain();
        this.gain.gain.value = this.muted ? 0 : this.volume * 0.45;
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -14;
        this.gain.connect(limiter).connect(ctx.destination);
        this.noise = ctx.createBuffer(1,Math.ceil(ctx.sampleRate*0.12),ctx.sampleRate);
        const data = this.noise.getChannelData(0);
        for (let i=0;i<data.length;i++) data[i]=Math.random()*2-1;
      }
      if (this.context.state !== 'running') await this.context.resume();
    } catch { /* Gameplay can run with audio unavailable. */ }
  }
  setLevel(volume, muted) {
    this.volume = volume; this.muted = muted;
    if (this.gain) this.gain.gain.setTargetAtTime(muted ? 0 : volume*0.45,this.context.currentTime,0.012);
  }
  tone([wave, start, end, duration, level], pitch=1, delay=0) {
    const c=this.context, time=c.currentTime+delay;
    const source=wave==='noise' ? c.createBufferSource() : c.createOscillator();
    const filter=c.createBiquadFilter(), envelope=c.createGain();
    filter.type='lowpass'; filter.frequency.value=2200;
    let frequency;
    if (wave==='noise') {
      source.buffer=this.noise; frequency=filter.frequency;
    } else {
      source.type=wave; frequency=source.frequency;
    }
    frequency.setValueAtTime(start*pitch,time);
    frequency.exponentialRampToValueAtTime(end*pitch,time+duration);
    envelope.gain.setValueAtTime(0.0001,time);
    envelope.gain.exponentialRampToValueAtTime(level,time+0.009);
    envelope.gain.exponentialRampToValueAtTime(0.0001,time+duration);
    source.connect(filter).connect(envelope).connect(this.gain);
    source.onended=()=>{source.disconnect();filter.disconnect();envelope.disconnect();};
    source.start(time);source.stop(time+duration+0.005);
  }
  play(type,pitch=1) {
    if (this.context?.state!=='running' || this.muted || !this.volume) return;
    if (voices[type]) this.tone(voices[type],pitch);
    if (chords[type]) chords[type].forEach((hz,i)=>{
      this.tone(['sine',hz,hz,0.38,0.22],1,i*0.085);
    });
  }
}
