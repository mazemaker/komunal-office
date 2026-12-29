#!/usr/bin/perl
# image.pl CACHE_DIR IMAGE...      makes images ready for the viewer
#
# Prints a JSON array with one entry per IMAGE: {"file":"<name>.png","w":820,"h":1180}, its size in pixels,
# or null when it can't be shown (missing, broken, not a kind Herdr draws).
#
# A mod's image() only shows files inside the app's folder, so each image gets a hard link in CACHE_DIR, which
# takes no space (a copy when it is on another disk). Its name follows the file's time and size: an image that
# was made again shows anew. What an earlier window showed is removed.
use strict;
use warnings;
use Cwd qw(abs_path);
use Digest::SHA qw(sha1_hex);
use File::Copy qw(copy);
use File::Path qw(make_path);

# MAX_SIDE, MAX_PIXELS: bigger ones are shown from a smaller copy (graphics cards stop at 16384 a side).
use constant { MAX_BYTES => 200 << 20, MAX_SIDE => 8192, MAX_PIXELS => 50e6, SMALLER => 4096, SVG_SIDE => 1600 };

my ($cache, @images) = @ARGV;
die "usage: image.pl CACHE_DIR IMAGE...\n" unless $cache && @images;
open STDERR, '>', '/dev/null';
make_path($cache);

# The kind of image, by its content, and its size in pixels.
sub kind_of {
  my ($path) = @_;
  open my $h, '<:raw', $path or return;
  read $h, my $d, 256 << 10;
  return unless defined $d && length $d > 30;
  return ('png', unpack 'NN', substr $d, 16, 8) if $d =~ /^\x89PNG\r\n\x1a\n/;
  return ('gif', unpack 'vv', substr $d, 6, 4) if $d =~ /^GIF8[79]a/;
  if ($d =~ /^BM/) { my ($w, $ht) = unpack 'l<l<', substr $d, 18, 8; return ('bmp', $w, abs $ht) }
  if ($d =~ /^RIFF....WEBP(VP8[ LX])/s) {
    return ('webp', map { $_ & 0x3fff } unpack 'vv', substr $d, 26, 4) if $1 eq 'VP8 ';
    if ($1 eq 'VP8L') { my $b = unpack 'V', substr $d, 21, 4; return ('webp', ($b & 0x3fff) + 1, ($b >> 14 & 0x3fff) + 1) }
    return ('webp', map { 1 + unpack 'V', "$_\0" } unpack 'a3a3', substr $d, 24, 6);
  }
  if ($d =~ /^\0\0\x01\0/) {
    my ($w, $ht) = (0, 0);
    for my $i (0 .. unpack('v', substr $d, 4, 2) - 1) {
      last if 8 + $i * 16 > length $d;
      my ($x, $y) = map { $_ || 256 } unpack 'CC', substr $d, 6 + $i * 16, 2;
      ($w, $ht) = ($x, $y) if $x > $w;
    }
    return ('ico', $w, $ht);
  }
  if ($d =~ /^\xff\xd8/) {
    my ($at, $turned) = (2, 0);
    while (1) {
      if ($at + 9 > length $d) { seek $h, length $d, 0; read($h, $d, 1 << 20, length $d) or return } # long notes come first
      return if $at + 9 > length $d;
      my ($ff, $mark, $len, $y, $x) = unpack 'CCnxnn', substr $d, $at, 9;
      return if $ff != 0xff;
      if ($mark == 0xff) { $at++; next }
      return ('jpg', $turned ? ($y, $x) : ($x, $y)) if $mark >= 0xc0 && $mark <= 0xcf && $mark != 0xc4 && $mark != 0xc8 && $mark != 0xcc;
      $turned = turned(substr $d, $at + 10, $len - 8) if $mark == 0xe1 && substr($d, $at + 4, 6) eq "Exif\0\0";
      $at += 2 + $len;
    }
  }
  if ($d =~ /(<svg\b[^>]*>)/s && $d !~ /^\s*<(?:!doctype\s+html|html)\b/i) {
    my $tag = $1;
    my ($w, $ht) = map { my ($n) = $tag =~ /\s$_=["']([\d.]+)(?:px)?["']/; $n } qw(width height);
    my ($vw, $vh) = $tag =~ /\bviewBox=["'][\s,]*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/;
    ($w, $ht) = ($vw, $vh) unless $w && $ht;
    return ('svg', $w || 300, $ht || 150);
  }
  # The rest (tiff, heic, avif) is read by macOS.
  my ($ext) = $d =~ /^(?:II\*\0|MM\0\*)/ ? 'tiff' : $d =~ /^....ftyp(?:hei|hev|mif|msf|avi)/s ? 'heic' : return;
  my $out = run_out('sips', '-g', 'pixelWidth', '-g', 'pixelHeight', $path) // return;
  return ($ext, $out =~ /pixelWidth: (\d+)\s+pixelHeight: (\d+)/);
}

# A photo kept on its side, with a note to turn it: Herdr does, so its width and height change places.
sub turned {
  my ($t) = @_;
  return 0 if length $t < 8;
  my ($s, $l) = $t =~ /^II/ ? ('v', 'V') : ('n', 'N');
  my $at = unpack $l, substr $t, 4, 4;
  return 0 if $at + 2 > length $t;
  for my $i (0 .. unpack($s, substr $t, $at, 2) - 1) {
    my $e = $at + 2 + 12 * $i;
    last if $e + 12 > length $t;
    return unpack($s, substr $t, $e + 8, 2) >= 5 if unpack($s, substr $t, $e, 2) == 0x0112;
  }
  return 0;
}

sub run_out { open my $h, '-|', @_ or return; local $/; my $out = <$h>; close $h or return; $out // '' }

sub ready {
  my ($path) = @_;
  $path = abs_path($path) // return;
  my ($size, $time) = (stat $path)[7, 9];
  return if !-f $path || !$size || $size > MAX_BYTES;
  my ($ext, $w, $h) = kind_of($path);
  return if !$ext || !$w || !$h;
  my $id = sha1_hex("$path\0$time\0$size");
  my $big = $w > MAX_SIDE || $h > MAX_SIDE || $w * $h > MAX_PIXELS;
  my $file = "$id." . ($ext eq 'heic' || ($big && $ext ne 'svg') ? 'png' : $ext);
  my $to = "$cache/$file";
  if (!-s $to) {
    if ($ext eq 'svg') {
      # Drawn once at its own size and then stretched: a bigger size keeps a small one sharp.
      open my $in, '<:raw', $path or return;
      my $d = do { local $/; <$in> };
      my $k = SVG_SIDE / ($w > $h ? $w : $h);
      my ($bw, $bh) = map { sprintf '%.2f', $_ * $k } $w, $h;
      $d =~ s{<svg\b([^>]*)>}{
        my $a = $1;
        my $end = $a =~ s{\s*/$}{} ? '/' : '';
        $a =~ s/\s(?:width|height)=(?:"[^"]*"|'[^']*')//g;
        $a .= qq( viewBox="0 0 $w $h") if $a !~ /\bviewBox=/;
        qq(<svg width="$bw" height="$bh"$a$end>)}es;
      open my $o, '>:raw', $to or return;
      print {$o} $d;
      close $o or return;
    } elsif ($file !~ /\.\Q$ext\E$/ || $big) {
      my @fit = $big ? ('-Z', SMALLER) : ();
      return if !defined run_out('sips', '-s', 'format', 'png', @fit, $path, '--out', $to) || !-s $to;
    } else {
      link $path, $to or copy($path, $to) or return;
    }
  }
  return { file => $file, w => $w, h => $h };
}

my (@out, %keep);
for my $path (@images) {
  my $i = ready($path);
  $keep{$i->{file}} = 1 if $i;
  push @out, $i ? sprintf('{"file":"%s","w":%s,"h":%s}', $i->{file}, 0 + $i->{w}, 0 + $i->{h}) : 'null';
}
if (%keep && opendir my $dir, $cache) {
  unlink "$cache/$_" for grep { /^[0-9a-f]{40}\.\w+$/ && !$keep{$_} } readdir $dir;
}
print '[', join(',', @out), "]\n";
