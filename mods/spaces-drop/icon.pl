#!/usr/bin/perl
# icon.pl CACHE_DIR FOLDER         the icon of the project in FOLDER, for the Spaces list
# icon.pl CACHE_DIR --file IMAGE   that image instead (picked by the person)
#
# Prints one JSON object: {"file":"<name>.png","w":64,"h":64,"tile":"light"}, or {} when there is none.
# `tile`: the icon is a see-through drawing and needs a light or dark square behind it.
#
# A mod's image() only shows files inside the app's folder, so a small copy goes to CACHE_DIR. The project
# itself is only read. macOS' `sips` reads every kind of image. Elsewhere png and ico are read here, and
# the others (svg, webp, jpg, gif) are copied as they are.
use strict;
use warnings;
use Cwd qw(abs_path);
use Digest::SHA qw(sha1_hex);
use File::Find;
use File::Path qw(make_path);

my ($cache, $folder, $picked) = @ARGV;
die "usage: icon.pl CACHE_DIR FOLDER | CACHE_DIR --file IMAGE\n" unless $cache && $folder;
open STDERR, '>', '/dev/null';
delete @ENV{qw(GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_PREFIX GIT_COMMON_DIR)}; # set when git itself started this
my $zlib = eval { require Compress::Zlib; 1 };

# FORMAT: raise it when a copy would come out differently, so the ones from before are made again.
use constant { PX => 64, FORMAT => 2, MAX_BYTES => 10 << 20, MAX_PIXELS => 2100 * 2100, MAX_LOOKED => 12, MAX_FILES => 20000 };

# Folders whose icons belong to something else: copies, built files, other people's code.
my $skip = qr{(?:^|/)(?:\.[^/]+|node_modules|backups?|dist|out|build|coverage|vendor|Pods|tests?|__tests__|fixtures|examples?|docs?|templates?|research|refs|old|archive|te?mp)/}i;
# Where a file called just "icon" or "logo" is the project's own.
my $home_of_icons = qr{(?:^|/)(?:assets|images?|img|icons?|public|static|app|src|resources|res)$}i;

# ---- finding

# 0: app icon, 1: favicon, 2: an svg of either (sips can't draw them all), 3: logo. undef: not an icon.
sub kind {
  my ($path) = @_;
  my ($dir, $name) = $path =~ m{^(?:(.*)/)?([^/]+)$} or return;
  my $own = !defined $dir || $dir =~ $home_of_icons;
  return if $name =~ /dark|mono|mask|splash|background|foreground|tinted|notification/i;
  return 0 if $name =~ /^(?:apple-(?:touch-)?icon|app[-_]?icon)[\w@.-]*\.(?:png|webp)$/i
    || $name =~ /^(?:android-chrome|icon|pwa)-?(?:180|192|256|512|1024)(?:x\d+)?\.png$/i
    || $name =~ /^ic_launcher\.(?:png|webp)$/i
    || ($name =~ /\.png$/i && ($dir // '') =~ /AppIcon\.appiconset$/i)
    || ($name =~ /^icon\.png$/i && $own);
  return 1 if $name =~ /^favicon[\w.-]*\.(?:png|ico)$/i || ($name =~ /^icon\.ico$/i && $own);
  return 2 if $name =~ /^favicon[\w.-]*\.svg$/i || ($name =~ /^icon\.svg$/i && $own);
  return 3 if $name =~ /^logo\.(?:png|svg)$/i && $own;
  return;
}

sub run_out { open my $h, '-|', @_ or return; local $/; my $out = <$h>; close $h or return; $out // '' }

# The home folder, or one above it, is no project (and far too big to look through).
sub too_wide {
  my ($dir) = @_;
  my $home = abs_path($ENV{HOME} // '/') // '/';
  $dir eq '/' || index("$home/", "$dir/") == 0;
}

# The project's top folder, then its icon files as [path, named by the project itself], the likeliest first.
sub candidates {
  my ($dir) = @_;
  $dir = abs_path($dir) // return;
  return if !-d $dir || too_wide($dir);
  my ($root, @files) = ($dir);
  my $top = run_out('git', '-C', $dir, 'rev-parse', '--show-toplevel') // '';
  $top =~ s/\r?\n\z//;
  $top = abs_path($top) // '' if $top ne '';
  my $repo = $top ne '' && !too_wide($top);
  $root = $top if $repo;
  # The icon JetBrains' IDEs show for a project; teams keep it in the repository.
  my %once;
  my @named = grep { -s $_ && !$once{$_}++ } map { ("$_/.idea/icon.svg", "$_/.idea/icon.png") } $dir, $root;
  if ($repo) {
    @files = split /\0/, run_out('git', '-C', $root, 'ls-files', '-z', '-co', '--exclude-standard') // '';
  } elsif (grep { -e "$dir/$_" } qw(package.json app.json index.html pubspec.yaml Cargo.toml go.mod
      pyproject.toml composer.json Gemfile project.godot public)) {
    # Not a repository: only a folder that is a project itself, not one that holds projects.
    my $seen = 0;
    find({ no_chdir => 1, preprocess => sub {
        my $deep = () = substr($File::Find::dir, length $dir) =~ m{/}g;
        return if $deep > 5 || $seen > MAX_FILES;
        grep { !/^\./ && !(-d "$File::Find::dir/$_" && "$_/" =~ $skip) } @_;
      }, wanted => sub { $seen++; push @files, substr($_, 1 + length $dir) if length($_) > length $dir } }, $dir);
  }
  # In a repository with several apps, the one the terminal is in comes first.
  my $here = $dir eq $root ? '' : substr($dir, 1 + length $root) . '/';
  my @found;
  for my $f (@files) {
    # A project without an icon of its own may still have one in its docs or its GitHub folder.
    my $last = $f =~ m{^(?:docs?|website|\.github)/}i;
    my $in = $f;
    $in =~ s{^\.github/|(?:^|(?<=/))docs?/}{}gi if $last;
    next if $in =~ $skip;
    my $kind = kind($in) // next;
    my $size = -s "$root/$f" or next;
    push @found, [$here ne '' && index($f, $here) == 0 ? 0 : 1, $kind + ($last ? 4 : 0), ($f =~ tr{/}{}), -$size, "$root/$f"];
  }
  return ($root, (map { [$_, 1] } @named), map { [$_->[4], 0] } sort { $a->[0] <=> $b->[0] || $a->[1] <=> $b->[1]
    || $a->[2] <=> $b->[2] || $a->[3] <=> $b->[3] || $a->[4] cmp $b->[4] } @found);
}

# Icons that come with a new project (starters.txt).
my %starter;
sub is_starter {
  my ($path, $data) = @_;
  if (!%starter) {
    (my $list = __FILE__) =~ s{[^/\\]*$}{starters.txt};
    if (open my $h, '<', $list) { /^([0-9a-f]{40})\b/ && ($starter{$1} = 1) while <$h> }
    $starter{none} = 1;
  }
  $data =~ s/\r//g if $path =~ /\.svg$/i;
  return $starter{sha1_hex($data)};
}

# ---- reading: an image as { w, h, px }, px its pixels as RGBA bytes

sub png_px {
  my ($d) = @_;
  return unless $zlib && substr($d, 0, 8) eq "\x89PNG\r\n\x1a\n";
  my ($at, $idat, $plte, $trns, $w, $h, $depth, $type, $lace) = (8, '', '', undef);
  while ($at + 8 <= length $d) {
    my ($len, $tag) = unpack 'Na4', substr $d, $at, 8;
    last if $at + 12 + $len > length $d;
    my $body = substr $d, $at + 8, $len;
    ($w, $h, $depth, $type, $lace) = unpack 'NNCCxxC', $body if $tag eq 'IHDR';
    $plte = $body if $tag eq 'PLTE';
    $trns = $body if $tag eq 'tRNS';
    $idat .= $body if $tag eq 'IDAT';
    last if $tag eq 'IEND';
    $at += 12 + $len;
  }
  return if !$w || !$h || $lace || $w * $h > MAX_PIXELS;
  my $chans = { 0 => 1, 2 => 3, 3 => 1, 4 => 2, 6 => 4 }->{$type} or return;
  return if $depth < 8 && $type != 0 && $type != 3;
  my $raw = Compress::Zlib::uncompress($idat) // return;
  my $bpp = $chans * $depth / 8;
  my $row = int(($w * $chans * $depth + 7) / 8);
  return if length $raw < ($row + 1) * $h;
  $bpp = 1 if $bpp < 1;
  my @prev = (0) x $row;
  my $px = '';
  for my $y (0 .. $h - 1) {
    my $f = ord substr $raw, $y * ($row + 1), 1;
    my @c = unpack 'C*', substr $raw, $y * ($row + 1) + 1, $row;
    if ($f == 1) { $c[$_] = ($c[$_] + $c[$_ - $bpp]) & 255 for $bpp .. $row - 1 }
    elsif ($f == 2) { $c[$_] = ($c[$_] + $prev[$_]) & 255 for 0 .. $row - 1 }
    elsif ($f == 3) { $c[$_] = ($c[$_] + ((($_ < $bpp ? 0 : $c[$_ - $bpp]) + $prev[$_]) >> 1)) & 255 for 0 .. $row - 1 }
    elsif ($f == 4) {
      for (0 .. $row - 1) {
        my ($l, $u, $ul) = $_ < $bpp ? (0, $prev[$_], 0) : ($c[$_ - $bpp], $prev[$_], $prev[$_ - $bpp]);
        my ($pl, $pu, $pul) = (abs($u - $ul), abs($l - $ul), abs($l + $u - 2 * $ul));
        $c[$_] = ($c[$_] + ($pl <= $pu && $pl <= $pul ? $l : $pu <= $pul ? $u : $ul)) & 255;
      }
    }
    @prev = @c;
    if ($depth == 16) { @c = @c[map { $_ * 2 } 0 .. $w * $chans - 1] }
    elsif ($depth < 8) {
      my ($per, $max) = (8 / $depth, (1 << $depth) - 1);
      my @v = map { my $x = $_; ($c[int($x / $per)] >> (8 - $depth * ($x % $per + 1))) & $max } 0 .. $w - 1;
      @c = $type == 3 ? @v : map { int($_ * 255 / $max) } @v;
    }
    $px .= $type == 6 ? pack('C*', @c)
      : $type == 2 ? join('', map { pack 'C4', @c[$_ * 3 .. $_ * 3 + 2], 255 } 0 .. $w - 1)
      : $type == 4 ? join('', map { pack 'C4', ($c[$_ * 2]) x 3, $c[$_ * 2 + 1] } 0 .. $w - 1)
      : $type == 0 ? join('', map { pack 'C4', ($_) x 3, 255 } @c)
      : join('', map { my $a = defined $trns && $_ < length $trns ? substr($trns, $_, 1) : "\xff";
          $_ * 3 + 3 <= length $plte ? substr($plte, $_ * 3, 3) . $a : "\0\0\0\0" } @c);
  }
  return { w => $w, h => $h, px => $px };
}

# The smallest picture in an .ico that is big enough, else its biggest.
sub ico_px {
  my ($d) = @_;
  return if length $d < 6 || substr($d, 0, 4) ne "\0\0\1\0";
  my @in;
  for my $i (0 .. unpack('v', substr $d, 4, 2) - 1) {
    last if 22 + $i * 16 > length $d;
    my ($w, $bits, $len, $off) = (unpack 'CCCCvvVV', substr $d, 6 + $i * 16, 16)[0, 5, 6, 7];
    push @in, [$w || 256, $bits, substr $d, $off, $len] if $off + $len <= length $d;
  }
  for my $e (sort { ($a->[0] < PX) <=> ($b->[0] < PX) || ($a->[0] < PX ? $b->[0] <=> $a->[0] : $a->[0] <=> $b->[0]) || $b->[1] <=> $a->[1] } @in) {
    my $b = $e->[2];
    if (my $png = png_px($b)) { return $png }
    next if length $b < 40 || unpack('V', $b) != 40;
    my ($w, $h, $bits, $packed, $used) = (unpack 'x4VVvvVx12V', $b)[0, 1, 3, 4, 5];
    $h /= 2; # the picture, then its mask
    next if $packed || !$w || $w > 256 || $h > 256 || $bits !~ /^(?:1|4|8|24|32)$/;
    my $colors = $bits > 8 ? 0 : $used || 1 << $bits;
    my ($row, $mrow) = (int(($bits * $w + 31) / 32) * 4, int(($w + 31) / 32) * 4);
    my $at = 40 + $colors * 4;
    next if length $b < $at + $row * $h;
    my $mask = length $b >= $at + ($row + $mrow) * $h ? $at + $row * $h : undef;
    my ($px, $solid) = ('', 0);
    for my $y (reverse 0 .. $h - 1) {
      for my $x (0 .. $w - 1) {
        my @c = $bits >= 24 ? unpack('C*', substr $b, $at + $y * $row + $x * $bits / 8, $bits / 8)
          : unpack('C3', substr $b, 40 + 4 * ((ord(substr $b, $at + $y * $row + int($x * $bits / 8), 1) >> (8 - $bits - $x * $bits % 8)) & ((1 << $bits) - 1)), 3);
        my $shown = !defined $mask || !(ord(substr $b, $mask + $y * $mrow + ($x >> 3), 1) >> (7 - ($x & 7)) & 1);
        my $a = $bits == 32 ? $c[3] : $shown ? 255 : 0;
        $solid ||= $a;
        $px .= pack 'C4', $c[2], $c[1], $c[0], $a;
      }
    }
    return { w => $w, h => $h, px => $px } if $solid;
  }
  return;
}

# ---- the copy

# No bigger than PX, without see-through edges, so icons with room around them come out as large as others.
sub trimmed {
  my ($i) = @_;
  my ($w, $h) = @$i{qw(w h)};
  my $k = PX / ($w > $h ? $w : $h);
  if ($k < 1) {
    my ($nw, $nh) = map { my $n = int($_ * $k + 0.5); $n || 1 } $w, $h;
    my ($fx, $fy, $px) = ($w / $nw, $h / $nh, '');
    for my $y (0 .. $nh - 1) {
      for my $x (0 .. $nw - 1) {
        my ($r, $g, $b, $a) = (0) x 4;
        for my $sy (0 .. 3) {
          for my $sx (0 .. 3) { # 16 looks per new pixel
            my @p = unpack 'C4', substr $i->{px}, 4 * (int(($y + ($sy + 0.5) / 4) * $fy) * $w + int(($x + ($sx + 0.5) / 4) * $fx)), 4;
            $r += $p[0] * $p[3]; $g += $p[1] * $p[3]; $b += $p[2] * $p[3]; $a += $p[3];
          }
        }
        $px .= $a ? pack('C4', map { int($_ + 0.5) } $r / $a, $g / $a, $b / $a, $a / 16) : "\0\0\0\0";
      }
    }
    ($w, $h, $i) = ($nw, $nh, { w => $nw, h => $nh, px => $px });
  }
  my ($l, $t, $r, $b) = ($w, $h, -1, -1);
  for my $y (0 .. $h - 1) {
    for my $x (0 .. $w - 1) {
      next if ord(substr $i->{px}, 4 * ($y * $w + $x) + 3, 1) < 16;
      $l = $x if $x < $l; $r = $x if $x > $r; $t = $y if $y < $t; $b = $y;
    }
  }
  return if $r < 0;
  my ($nw, $nh) = ($r - $l + 1, $b - $t + 1);
  return { w => $nw, h => $nh, px => join '', map { substr $i->{px}, 4 * ($_ * $w + $l), 4 * $nw } $t .. $b };
}

# See-through or not, light or dark, how much of its square the drawing fills. undef: nothing to see
# (blank, or an svg sips couldn't draw).
sub look {
  my ($i) = @_;
  my ($w, $h) = @$i{qw(w h)};
  my @p = map { [unpack 'C4', $_] } unpack '(a4)*', $i->{px};
  my @corner = @{$p[0]};
  my $white = $corner[3] >= 128 && !grep { $_ < 230 } @corner[0 .. 2];
  my ($seen, $lum, $l, $t, $r, $b) = (0, 0, $w, $h, -1, -1);
  my @min = (255) x 3;
  my @max = (0) x 3;
  for my $n (0 .. $#p) {
    my $c = $p[$n];
    next if $c->[3] < 128;
    $seen++;
    $lum += (0.2126 * $c->[0] + 0.7152 * $c->[1] + 0.0722 * $c->[2]) / 255;
    for (0 .. 2) { $min[$_] = $c->[$_] if $c->[$_] < $min[$_]; $max[$_] = $c->[$_] if $c->[$_] > $max[$_] }
    next if $white && !grep { abs($c->[$_] - $corner[$_]) > 32 } 0 .. 2;
    my ($x, $y) = ($n % $w, int($n / $w));
    $l = $x if $x < $l; $r = $x if $x > $r; $t = $y if $y < $t; $b = $y;
  }
  my $cover = $seen / ($w * $h);
  return if $cover < 0.02 || $r < 0;
  return if $cover > 0.95 && !grep { $max[$_] - $min[$_] > 24 } 0 .. 2;
  my $fill = $white ? ($r - $l + 1) * ($b - $t + 1) / ($w * $h) : 1;
  return { tile => $cover >= 0.7 ? '' : $lum / $seen > 0.6 ? 'dark' : 'light', fill => $fill * ($w < $h ? $w / $h : $h / $w) };
}

sub png_file {
  my ($i) = @_;
  my $chunk = sub { my $c = $_[0] . $_[1]; pack('N', length $_[1]) . $c . pack 'N', Compress::Zlib::crc32($c) };
  my $rows = join '', map { "\0" . substr $i->{px}, $_ * 4 * $i->{w}, 4 * $i->{w} } 0 .. $i->{h} - 1;
  return "\x89PNG\r\n\x1a\n" . $chunk->('IHDR', pack 'NNCCCCC', @$i{qw(w h)}, 8, 6, 0, 0, 0)
    . $chunk->('IDAT', Compress::Zlib::compress($rows)) . $chunk->('IEND', '');
}

# An svg that is copied as it is: its shape, and a guess at its square from the colors it names.
sub svg_look {
  my ($d) = @_;
  my ($tag) = $d =~ /(<svg\b[^>]*>)/s or return;
  my ($w, $h) = $tag =~ /\bviewBox=["'][\s,]*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/;
  ($w, $h) = map { my ($n) = $tag =~ /\s$_=["']([\d.]+)/; $n } qw(width height) unless $w && $h;
  ($w, $h) = (1, 1) unless $w && $h;
  $d =~ s{<(defs|clipPath|mask)\b.*?</\1>}{}gs; # not drawn themselves
  my $square = 0;
  while ($d =~ /<rect\b([^>]*)>/gs) {
    my $r = $1;
    next if $r =~ /fill=["']none/ || $r =~ /\b(?:x|y)=["'][1-9]/;
    my ($rw) = $r =~ /\bwidth=["']([\d.]+%?)/ or next;
    $square = 1 if $rw eq '100%' || ($rw !~ /%/ && $rw >= 0.9 * $w);
  }
  my @lum = map { my @c = map { hex } length == 3 ? map { $_ x 2 } split // : unpack 'A2A2A2', $_; (0.2126 * $c[0] + 0.7152 * $c[1] + 0.0722 * $c[2]) / 255 }
    $d =~ /#([0-9a-f]{6}|[0-9a-f]{3})\b/gi;
  push @lum, 1 if $d =~ /(?:fill|stroke)\s*[=:]\s*["']?white\b/;
  my $light = @lum && !grep { $_ <= 0.6 } @lum;
  my $k = PX / ($w > $h ? $w : $h);
  return { w => $w * $k, h => $h * $k, tile => $square ? '' : $light ? 'dark' : 'light', fill => $w < $h ? $w / $h : $h / $w };
}

sub put {
  my ($name, $data) = @_;
  open my $o, '>:raw', "$cache/$name.$$" or return;
  print {$o} $data;
  close $o or return;
  return rename "$cache/$name.$$", "$cache/$name";
}

# The copy of one image: { file, w, h, tile, fill }, or undef when it can't be used. `asked`: the person or
# the project named this very file. What was found out is kept beside the copy, named after the image's content.
sub icon {
  my ($path, $asked) = @_;
  my $size = -s $path or return;
  return if $size > MAX_BYTES;
  open my $h, '<:raw', $path or return;
  my $data = do { local $/; <$h> };
  close $h;
  return if !$asked && is_starter($path, $data);
  my $ext = $path =~ /\.(png|ico|svg|webp|jpe?g|gif)$/i ? lc $1 : return;
  my $id = sha1_hex($data) . '-' . FORMAT . ($asked ? 'a' : '');
  if (open my $n, '<', "$cache/$id.txt") {
    my ($file, $w, $ht, $tile, $fill) = split / /, <$n> // '';
    return if !$file;
    return { file => $file, w => $w, h => $ht, tile => $tile eq '-' ? '' : $tile, fill => $fill } if $w && -s "$cache/$file";
  }
  my ($i, $drawn);
  if ($zlib) {
    my $tmp = "$cache/$id.$$.png";
    if (defined run_out('sips', '-s', 'format', 'png', '-Z', PX, $path, '--out', $tmp) && open my $t, '<:raw', $tmp) {
      $i = png_px(do { local $/; <$t> });
      $drawn = 1 if $i;
      close $t;
    }
    unlink $tmp;
    $i //= $ext eq 'png' ? png_px($data) : $ext eq 'ico' ? ico_px($data) : undef;
  }
  $i = trimmed($i) if $i;
  my $look = $i ? look($i) : undef;
  my $out;
  if ($look) {
    $out = { %$look, file => "$id.png", w => $i->{w}, h => $i->{h} } if put("$id.png", png_file($i));
  } elsif ($asked || !$drawn && !$i) {
    # Not read here: Herdr draws these itself.
    my $as = $ext eq 'svg' ? svg_look($data) : $ext eq 'ico' ? undef : { w => PX, h => PX, tile => '', fill => 1 };
    $out = { %$as, file => "$id.$ext" } if $as && put("$id.$ext", $data);
  }
  put("$id.txt", $out ? join(' ', @$out{qw(file w h)}, $out->{tile} || '-', sprintf '%.2f', $out->{fill}) : '0 0');
  return $out;
}

make_path($cache);
my $best;
if ($folder eq '--file') {
  $best = icon($picked, 1) if defined $picked;
} else {
  my ($root, @all) = candidates($folder);
  my $looked = 0;
  for (@all) {
    my ($path, $named) = @$_;
    last if $looked++ >= MAX_LOOKED;
    my $real = abs_path($path) // next;
    next if index($real, "$root/") != 0; # a link out of the project
    my $i = icon($path, $named) or next;
    next if !$named && ($i->{w} < 0.4 * $i->{h} || $i->{h} < 0.4 * $i->{w}); # a banner: nothing to see at 16px
    $best = $i if !$best || $i->{fill} > $best->{fill};
    last if $named || $best->{fill} >= 0.5; # a small drawing on a white square is unreadable at 16px: look for a fuller one
  }
}
if ($best) { printf qq({"file":"%s","w":%.0f,"h":%.0f,"tile":"%s"}\n), @$best{qw(file w h tile)} }
else { print "{}\n" }
