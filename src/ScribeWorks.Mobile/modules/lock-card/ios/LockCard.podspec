Pod::Spec.new do |s|
  s.name           = 'LockCard'
  s.version        = '0.1.0'
  s.summary        = 'Native recorder and lock-screen card of the ScribeWorks app'
  s.description    = 'The lock-card native module of the ScribeWorks app'
  s.license        = 'MIT'
  s.author         = 'ScribeWorks'
  s.homepage       = 'https://github.com/scribeworksapp/scribeworks'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/scribeworksapp/scribeworks.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # Live Activities need iOS 16.1+ but the pod supports older versions at run time, so ActivityKit is weak-linked.
  s.weak_frameworks = 'ActivityKit'

  s.source_files = '*.swift'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
