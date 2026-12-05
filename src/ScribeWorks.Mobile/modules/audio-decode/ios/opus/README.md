# Vendored libopus (decoder subset)

- Upstream: Opus codec reference implementation 1.5.2, from https://downloads.xiph.org/releases/opus/opus-1.5.2.tar.gz
- Licence: three-clause BSD, see `COPYING` (royalty-free patent licences listed at https://opus-codec.org/license/).
- Why vendored: the only CocoaPods of libopus are abandoned (`libopus` 1.1) or ship a prebuilt xcframework that
  excludes arm64 simulators (`YbridOpus`).
- What is here: the files the Ogg Opus decoder needs (CELT and SILK decode, `opus_decoder`, multistream decoder,
  repacketizer, extensions), the public headers in `include/`, and the internal headers. No encoder, no DNN, no x86 or
  ARM assembly or intrinsics (plain C, floating point).
- `config.h` is ours: it sets what upstream's configure would (`OPUS_BUILD`, `USE_ALLOCA`, `HAVE_LRINT`,
  `HAVE_LRINTF`, `PACKAGE_VERSION`). The pod defines `HAVE_CONFIG_H`.
- The source files are unmodified upstream files. To update: unpack a new release, copy the same files, and decode a
  small Ogg Opus file with a host `cc` build of this subset to prove the list still links.
