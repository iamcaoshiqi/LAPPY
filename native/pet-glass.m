#import <AppKit/AppKit.h>
#include <node_api.h>

// AppKit draws only the material. All interaction still belongs to Chromium.
@interface PetGlass : NSGlassEffectContainerView
@end
@implementation PetGlass
- (NSView *)hitTest:(NSPoint)point { return nil; }

// Chromium draws the foreground outside AppKit's adaptive content view.
// Keep it legible even when the desktop and the app have opposite brightness.
- (void)updateTint {
  NSAppearanceName mode = [self.effectiveAppearance bestMatchFromAppearancesWithNames:
    @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]];
  BOOL dark = [mode isEqualToString:NSAppearanceNameDarkAqua];
  NSColor *tint = [NSColor colorWithWhite:dark ? 0 : 1 alpha:0.38];
  for (NSGlassEffectView *pane in self.contentView.subviews) pane.tintColor = tint;
}

- (void)viewDidChangeEffectiveAppearance {
  [super viewDidChangeEffectiveAppearance];
  [self updateTint];
}
@end

static PetGlass *glassForView(NSView *root) {
  for (NSView *view in root.subviews) {
    if ([view isKindOfClass:PetGlass.class]) return (PetGlass *)view;
  }

  PetGlass *glass = [[PetGlass alloc] initWithFrame:root.bounds];
  glass.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
  NSView *group = [[NSView alloc] initWithFrame:glass.bounds];
  glass.contentView = group;
  for (int i = 0; i < 3; i++) {
    NSGlassEffectView *pane = [[NSGlassEffectView alloc] initWithFrame:NSZeroRect];
    pane.style = NSGlassEffectViewStyleRegular;
    [group addSubview:pane];
  }
  [root addSubview:glass positioned:NSWindowBelow relativeTo:nil];
  [glass updateTint];
  return glass;
}

static napi_value updateGlass(napi_env env, napi_callback_info info) {
  size_t argc = 2, bytes, length;
  napi_value args[2];
  napi_typedarray_type type;
  void *handle, *data;
  if (napi_get_cb_info(env, info, &argc, args, NULL, NULL) != napi_ok || argc != 2 ||
      napi_get_buffer_info(env, args[0], &handle, &bytes) != napi_ok || bytes != sizeof(void *) ||
      napi_get_typedarray_info(env, args[1], &type, &length, &data, NULL, NULL) != napi_ok ||
      type != napi_float64_array || length != 15) return NULL;

  // The handle comes exclusively from BrowserWindow in the main process.
  NSView *root = (__bridge NSView *)*(void **)handle;
  PetGlass *glass = glassForView(root);
  const double *frame = data;
  NSArray<NSView *> *panes = glass.contentView.subviews;
  for (NSUInteger i = 0; i < 3; i++) {
    NSGlassEffectView *pane = (NSGlassEffectView *)panes[i];
    CGFloat x = frame[0], y = frame[1], w = frame[2], h = frame[3], opacity = frame[4];
    frame += 5;
    pane.hidden = !(opacity > 0 && w > 0 && h > 0);
    if (pane.hidden) continue;
    if (!root.isFlipped) y = NSHeight(root.bounds) - y - h;
    pane.frame = NSMakeRect(x, y, w, h);
    pane.cornerRadius = h / 2;
    pane.alphaValue = opacity;
  }
  return NULL;
}

NAPI_MODULE_INIT() {
  napi_value fn;
  napi_create_function(env, "updateGlass", NAPI_AUTO_LENGTH, updateGlass, NULL, &fn);
  return fn;
}
