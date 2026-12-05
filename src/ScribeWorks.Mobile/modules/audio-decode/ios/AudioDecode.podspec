Pod::Spec.new do |s|
  s.name           = 'AudioDecode'
  s.version        = '0.1.0'
  s.summary        = 'Decodes audio files to 16 kHz mono float PCM'
  s.description    = 'The audio-decode native module of the ScribeWorks app'
  s.license        = 'MIT'
  s.author         = 'ScribeWorks'
  s.homepage       = 'https://github.com/scribeworksapp/scribeworks'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/scribeworksapp/scribeworks.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # Our Swift, plus a vendored decoder-only subset of libopus 1.5.2 (BSD-3-Clause, see opus/README.md). Only the
  # three public Opus headers are visible to Swift, through this pod's module.
  s.source_files = ['*.swift', 'opus/**/*.{c,h}']
  s.public_header_files = ['opus/include/opus.h', 'opus/include/opus_types.h', 'opus/include/opus_defines.h']
  s.preserve_paths = ['opus/COPYING', 'opus/README.md']
  s.compiler_flags = '-w'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule',
    'GCC_PREPROCESSOR_DEFINITIONS' => '$(inherited) HAVE_CONFIG_H=1',
    'HEADER_SEARCH_PATHS' => '$(inherited) "${PODS_TARGET_SRCROOT}/opus" "${PODS_TARGET_SRCROOT}/opus/include" ' \
                             '"${PODS_TARGET_SRCROOT}/opus/celt" "${PODS_TARGET_SRCROOT}/opus/silk" ' \
                             '"${PODS_TARGET_SRCROOT}/opus/src"'
  }
end
