#!/usr/bin/env python3
"""Fit a small causal FIR/tanh model to aligned mono PCM WAV pairs. NumPy only."""
import argparse, json, wave
from pathlib import Path
import numpy as np

def read_wav(path):
    with wave.open(str(path), 'rb') as f:
        rate, channels, width = f.getframerate(), f.getnchannels(), f.getsampwidth()
        raw = f.readframes(f.getnframes())
    if width == 2:
        data = np.frombuffer(raw, '<i2').astype(float) / 32768
    elif width == 3:
        b = np.frombuffer(raw, np.uint8).reshape(-1, 3).astype(np.int32)
        v = b[:, 0] | b[:, 1] << 8 | b[:, 2] << 16
        data = ((v ^ 0x800000) - 0x800000).astype(float) / 8388608
    elif width == 4:
        data = np.frombuffer(raw, '<i4').astype(float) / 2147483648
    else:
        raise ValueError('Use WAV PCM entero de 16, 24 o 32 bits')
    if channels != 1:
        raise ValueError('Las dos capturas deben ser mono; no se mezclan canales automáticamente')
    if not np.isfinite(data).all():
        raise ValueError('Audio no finito')
    return rate, data

def forward(x, weights, cache=False):
    saved = []
    for w in weights:
        taps, drive, bias, gain = w[:-3], w[-3], w[-2], w[-1]
        frames = np.lib.stride_tricks.sliding_window_view(np.pad(x, (len(taps)-1, 0)), len(taps))[:, ::-1]
        filtered = frames @ taps
        t = np.tanh(drive * filtered + bias)
        if cache:
            saved.append((frames, filtered, t, np.tanh(bias)))
        x = gain * (t - np.tanh(bias))
    return x, saved

def gradients(x, target, weights, warmup=128):
    predicted, saved = forward(x, weights, True)
    denom = max(np.mean(target[warmup:]**2), 1e-8)
    error = predicted - target
    loss = np.mean(error[warmup:]**2) / denom
    delta = 2 * error / ((len(x)-warmup) * denom)
    delta[:warmup] = 0
    grads = []
    for w, (frames, filtered, t, tb) in reversed(list(zip(weights, saved))):
        drive, bias, gain = w[-3:]
        du = delta * gain * (1-t*t)
        grad = np.r_[frames.T @ (du*drive), np.sum(du*filtered), np.sum(du)-np.sum(delta)*gain*(1-tb*tb), np.sum(delta*(t-tb))]
        grads.append(grad)
        taps = w[:-3]
        delta = np.convolve(du*drive, taps[::-1], 'full')[len(taps)-1:len(taps)-1+len(x)]
    return float(loss), grads[::-1]

def train(x, y, stages=2, taps=9, steps=600, seed=7):
    split = int(len(x)*.75)
    if min(split, len(x)-split) < 4096:
        raise ValueError('Use al menos medio segundo de captura, preferiblemente una interpretación larga y variada')
    weights = []
    for _ in range(stages):
        w = np.zeros(taps+3);w[0] = 1;w[-3:] = [1, 0, 1];weights.append(w)
    moment = [np.zeros_like(w) for w in weights]; variance = [np.zeros_like(w) for w in weights]
    rng = np.random.default_rng(seed)
    def metric(ws):
        prediction, _ = forward(x[split:], ws)
        return float(np.mean((prediction[128:]-y[split+128:])**2)/max(np.mean(y[split+128:]**2), 1e-8))
    initial = metric(weights);best_loss = initial;best = [w.copy() for w in weights]
    for step in range(1, steps+1):
        start = int(rng.integers(0, split-4096+1))
        loss, grads = gradients(x[start:start+4096], y[start:start+4096], weights)
        if not np.isfinite(loss):raise ValueError('El entrenamiento divergió')
        for i, grad in enumerate(grads):
            grad = np.clip(grad, -10, 10)
            moment[i] = .9*moment[i]+.1*grad;variance[i] = .999*variance[i]+.001*grad*grad
            weights[i] -= .005 * (moment[i]/(1-.9**step))/(np.sqrt(variance[i]/(1-.999**step))+1e-8)
            weights[i][:-3] = np.clip(weights[i][:-3], -8, 8)
            norm = np.abs(weights[i][:-3]).sum()
            if norm>16:weights[i][:-3] *= 16/norm
            weights[i][-3:] = np.clip(weights[i][-3:], [.01, -1, .01], [16, 1, 4])
        if step%25 == 0 or step == steps:
            current = metric(weights)
            if current<best_loss:best_loss=current;best=[w.copy() for w in weights]
    return best, {'initialValidationESR': initial, 'validationESR': best_loss, 'steps': steps, 'split': 'first 75% train / last 25% validation'}

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('clean',type=Path);ap.add_argument('processed',type=Path);ap.add_argument('output',type=Path)
    ap.add_argument('--name',default='Mi captura');ap.add_argument('--steps',type=int,default=600)
    ap.add_argument('--stages',type=int,choices=range(1,5),default=2);ap.add_argument('--taps',type=int,choices=range(1,64),default=9)
    ap.add_argument('--delay',type=int,default=0,help='Muestras de retraso de la grabación procesada; negativo si se adelanta')
    args=ap.parse_args()
    if args.steps<1:ap.error('--steps debe ser positivo')
    rate,x=read_wav(args.clean);rate2,y=read_wav(args.processed)
    if rate!=rate2 or rate not in [44100,48000,88200,96000]:ap.error('Las capturas deben tener la misma frecuencia soportada')
    if args.delay>=0:y=y[args.delay:]
    else:x=x[-args.delay:]
    length=min(len(x),len(y));x=x[:length];y=y[:length]
    if max(np.abs(x),default=0)<1e-5 or max(np.abs(y),default=0)<1e-5:ap.error('Las dos capturas deben tener señal')
    if max(np.abs(x))>=.999 or max(np.abs(y))>=.999:ap.error('Las capturas alcanzan el máximo PCM; vuelve a capturar con margen')
    weights,report=train(x,y,args.stages,args.taps,args.steps)
    model={'format':'capzule-capture-v1','name':args.name[:80],'sampleRate':rate,'stages':[{'taps':w[:-3].tolist(),'drive':float(w[-3]),'bias':float(w[-2]),'gain':float(w[-1])} for w in weights]}
    if report['validationESR']>=report['initialValidationESR']:ap.error('No mejoró la validación; revisa alineación y capturas. No se exportó el modelo')
    args.output.write_text(json.dumps(model,indent=2)+'\n')
    args.output.with_suffix('.metrics.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report))
if __name__=='__main__':main()
