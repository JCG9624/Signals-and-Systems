# Speech Spectrogram Studio · Beta

A beta teaching studio for introductory exploration in Joaquin Carrasco's Signals and Systems course. Built with plain HTML, CSS, ES modules, Canvas and Web Audio. The entry point is `Speech_Spectrogram_Studio.html` at the repository root; modules and audio are in `studios/speech-spectrogram/`.

For more detailed study and further development, use [Aalto University's resources on short-time speech analysis](https://speechprocessingbook.aalto.fi/representations/short-time-analysis/). The studio is listed under Applications (extracurricular) in the discrete-time part of the course website.

Four experiments:
- Build the STFT with synchronised speech playback, moving windows, individual frame FFTs, and a progressively revealed spectrogram.
- Compare words, two speakers, and concatenated word orders on shared scales.
- Compare short and long windows on the same recording.
- Reverse the complete waveform to demonstrate equal full-record FFT magnitudes with changed temporal structure.

The full complex FFT preserves phase and is invertible. The pedagogical comparison concerns the whole-record magnitude spectrum.

## Audio attribution

20 original WAV files from the [Free Spoken Digit Dataset](https://github.com/Jakobovski/free-spoken-digit-dataset), Zohar Jackson and contributors, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Files `0_jackson_0.wav` through `9_jackson_0.wav` and `0_nicolas_0.wav` through `9_nicolas_0.wav` are bundled unchanged at 8 kHz, mono PCM 16-bit. Sequences assembled in the browser add silent gaps; reversal reverses every sample. These audio adaptations retain CC BY-SA 4.0.

## Numerical conventions

Symmetric Hann/Hamming or rectangular windows; window centres at `m*hop/fs`, zero extension at boundaries; radix-2 FFT with explicit selectable padding. Spectra use one-sided amplitudes divided by the window sum (record length for the global spectrum), with doubling except at DC and Nyquist. Display uses `20*log10(amplitude)` relative to one, equivalent to `10*log10(amplitude**2)`. It is not a physical PSD. All compared images share a fixed colour scale; built-in waveform levels are unchanged.

Uploaded audio is decoded locally at 16 kHz to mono and truncated to ten seconds. No audio is uploaded to a service. The app does not run a speech recogniser; labels are dataset metadata.

## References

- [Aalto: Short-time analysis of speech and audio signals](https://speechprocessingbook.aalto.fi/representations/short-time-analysis/)
- [MathWorks: spectrogram](https://www.mathworks.com/help/signal/ref/spectrogram.html)

Run meaningful numerical checks with `node --test tests/speech-spectrogram.test.mjs`.
