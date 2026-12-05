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

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
