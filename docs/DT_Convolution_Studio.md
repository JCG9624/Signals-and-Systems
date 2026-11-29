# Discrete-time Convolution Studio

Open [the studio](../DT_Convolution_Studio.html) from the Chapter 12 card on the index. The notation follows Section 12.4.1 of the Signals and Systems notes: the unit pulse is δ, the pulse response is h = Sδ, and l is the summation index.

The three views distinguish two ways of reading the same convolution:

1. **Decomposition:** choose a fixed l and see the component x[l]δ_l[n], with δ_l[n] = δ[n − l]. The sequence index n varies across the plot.
2. **Shifted responses:** the LTI system maps x[l]δ_l to x[l]h_l, with h_l[n] = h[n − l]. Build the output by adding these responses. The index l is fixed for each individual response; n varies across the plot.
3. **Observation index:** fix n₀ and display x[l] alongside h[n₀ − l] as functions of l. Increasing l reads x forwards and the argument of h backwards. Multiply matching samples and sum their signed products to obtain y[n₀].

The default example is

- x[n] = δ[n + 1] + 2δ[n] − δ[n − 2];
- h[n] = δ[n] + 0.5δ[n − 1] + 0.25δ[n − 2].

At n₀ = 2, the only nonzero products are x[0]h[2] = 0.5 and x[2]h[0] = −1. Therefore y[2] = −0.5. This example is also used in the companion figure for the notes.

## Controls and examples

Choose custom finite samples, a rectangular pulse, alternating samples, a finite exponential or a unit pulse. The first input index may be negative. Choose a custom FIR pulse response, a moving average, first difference, delay/advance, accumulator or exponential pulse response. Shift d may also be negative.

Use the pulse-index slider in Steps 1 and 2 to inspect a particular input sample. Step 2 can add the nonzero pulse responses one at a time, or animate their construction. The vertical scale includes every intermediate sum, so cancellation cannot clip a partial result.

In Step 3, the observation slider and its number field move by integer indices. Select an output stem to set n₀, or a stem in the overlap/product plots to inspect a summand. Open the terms table to see the two indices and their product. “Swap x and h” changes the overlap construction while preserving y. The overlap plot keeps a fixed horizontal axis throughout observation playback, so the stationary sequence stays in place. The selected output is marked by an outlined dot; there is no moving time cursor.

“Copy experiment link” preserves the settings in the URL fragment. Opening a different experiment link in the same tab also restores its settings. Reset returns to the default signed example.

## Numerical model

All inputs have finite duration and are exactly zero elsewhere. A custom sequence contains at most 25 coefficients. Accumulator and exponential pulse responses are genuinely infinite: each displayed output value sums every finite input sample, without truncating a response tail or approximating an integral. Their plots use a finite index window, which is labelled in the interface. For FIR responses, the automatic window contains the complete output support plus two zero samples on either side.

DT unit pulses have finite value 1 at n = 0. The convolution is a sum of sample products, with no T_s or integration-step factor. Custom FIR samples are zero outside their listed support; accumulators and exponentials include the sample at their starting index.

Run `node --test tests/*.cjs` for the numerical checks. The DT cases cover independent finite coefficient multiplication, negative indices, pulse decomposition, each shifted response, signed contributions, commutativity, delay and advance, moving averages, first differences, exact accumulation, the exponential difference equation, linearity, time invariance and zero-input cases.
