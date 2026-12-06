// The iPhone screen-share extension (ReplayKit "Broadcast Upload"): while a call shares the screen, iOS runs this
// small extension, which sends each screen frame to the app over a socket in the shared App Group. The app's WebRTC
// (react-native-webrtc's ScreenCapturer: Info.plist RTCAppGroupIdentifier / RTCScreenSharingExtension in app.json)
// reads them and sends them in the call. JS side: src/lib/screenshare.js.
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = () => ({
  type: 'broadcast-upload',
  name: 'ReTidlScreen',
  displayName: 'ReTidl',
  bundleIdentifier: '.broadcast',
  deploymentTarget: '15.1',
  frameworks: ['ReplayKit'],
  entitlements: { 'com.apple.security.application-groups': ['group.com.untidl.app'] },
});
