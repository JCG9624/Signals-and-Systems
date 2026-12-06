# CT to DT Conversion Studio

Three linked comparison tabs: step response, frequency response in Hz, and pole positions. A logarithmic sample-period sweep animates all three while retaining plot limits.

The browser implements ZOH, modified FOH, impulse invariance, Tustin, prewarped Tustin, pole–zero matching, and iterative rational least-squares fitting. Optional forward/backward Euler and generalised bilinear comparisons illustrate numerical stability regions. Multiple methods can be shown together.

## Scope and conventions

- Proper real SISO rational transfer functions of order 0–4; no transport delays.
- Common polynomial factors are removed before conversion.
- All step plots show zero-state transfer-function responses. The modified FOH initial-state convention is explained in the interface.
- Impulse invariance uses `h_d[n] = Ts h_c(n Ts)` and requires a strictly proper model.
- Matched conversion maps finite roots exponentially, maps all but one zero at infinity to `z=-1`, and matches the low-frequency Laurent coefficient. This preserves the one-sample relative delay for a strictly proper system and also covers integrators.
- Least-squares fitting uses iterative rational reweighting followed by output-error refinement on 240 uniform frequency samples below Nyquist. The Tustin model is retained as a baseline when its order fits. No stability guarantee is imposed on the fit. This is an independent browser implementation, not MATLAB's vector-fitting optimizer, and its fitted coefficients can differ.
- MATLAB's `damped` / TR-BDF2 method is specific to sparse state-space models and is not represented as a transfer-function conversion here.
- Frequency curves for unstable or boundary-pole models are explicitly labelled algebraic evaluations.

The reference CT step and ZOH/FOH conversions use a scaling-and-squaring matrix exponential; integrators and repeated roots do not require inversion of A. Generalised bilinear state-space formulas are used for the Euler/Tustin family. The inspected transfer function and MATLAB export preserve the current system and options.

## Checks

```sh
python tests/generate-ct-to-dt-reference.py
node tests/ct-to-dt-numerics.test.mjs
```

The generated fixtures compare 261 conversions with independent SciPy results across stable, unstable, resonant, repeated-pole and fourth-order models. Checks cover frequency response, initial step samples, ZOH sample matching, exact prewarp calibration, matched-conversion conventions, stability boundaries, the bilinear endpoints and the least-squares fitting objective. SciPy is used only for offline verification; the deployed tool is a static site with no external runtime requests.

Before publication, after changing any JavaScript or CSS, run:

```sh
python scripts/version_ct_to_dt_assets.py
node --check studios/ct-to-dt/app.mjs
```

Serve the repository root over HTTP and open `CT_to_DT_Conversion_Studio.html`. Equations use local KaTeX in native MathML mode; see `vendor/KaTeX-LICENSE`.

## References

- [MathWorks c2d](https://www.mathworks.com/help/control/ref/dynamicsystem.c2d.html)
- [MathWorks conversion methods](https://www.mathworks.com/help/control/ug/continuous-discrete-conversion-methods.html)
- [MathWorks c2dOptions](https://www.mathworks.com/help/control/ref/c2doptions.html)
- [SciPy cont2discrete](https://docs.scipy.org/doc/scipy/reference/generated/scipy.signal.cont2discrete.html)
- G. Zhang, X. Chen and T. Chen, *Digital redesign via the generalised bilinear transformation*, International Journal of Control 82(4), 741–754, 2009. [Author manuscript](https://www.polyu.edu.hk/ama/profile/gfzhang/Research/ZCC09_IJC.pdf).
- [GNU Octave's public matched-conversion convention](https://github.com/gnu-octave/pkg-control/blob/main/inst/%40tf/__c2d__.m). The studio implements the root mapping and low-frequency gain limit independently.

Teaching prompts: Joaquin Carrasco. Code: ChatGPT.
