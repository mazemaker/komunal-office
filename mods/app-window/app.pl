#!/usr/bin/perl
# What the app-window mod asks of this Mac. A project is named by its folder and described in a file of yours,
# data/app-window/<any name>.json in Herdr's folder (README.md says what is in it): commands are only run from there,
# never from a file that came with a repository.
#
#   app.pl find <folder>                    the project a space's folder belongs to: { folder } or {}
#   app.pl state <project>                  { name, sizes, screens, size, running, built, changed, building, ended, mark, ... }
#   app.pl wait <project> <mark>            the same, once something of it changed, at most a minute later
#   app.pl build <project> [open <size>]    builds here, in the terminal it is called from, then opens the app
#   app.pl open <project> <size>            opens a copy of the built app, behind the other windows: {} or { error }
#   app.pl front|quit <project>             that copy
#   app.pl pictures <project> <screen>      the screen at every size, without a window: { pictures: [{ size, file, w, h, error, said }] }
#   app.pl list                             every description and what is wrong with it
use strict;
use warnings;
use Cwd qw(realpath);
use Fcntl qw(:flock);
use File::Basename qw(dirname basename);
use File::Find ();
use File::Path qw(make_path remove_tree);
use File::Spec;
use JSON::PP;
use Time::HiRes qw(sleep time stat);

my $PATIENCE = 60;    # seconds a program gets for its picture
my $home = realpath(dirname(File::Spec->rel2abs(__FILE__)) . "/../..");
my $data = "$home/data/app-window";
my $json = JSON::PP->new->canonical;
my ($do, $arg, @rest) = @ARGV;
$do //= "";

sub answer { print $json->encode($_[0]), "\n"; exit 0 }
sub yes { $_[0] ? JSON::PP::true : JSON::PP::false }
sub run { open(my $p, "-|", @_) or return ""; local $/; my $out = <$p>; close $p; $out // "" }
sub slurp { open(my $f, "<", $_[0]) or return undef; local $/; <$f> }
sub spill { open(my $f, ">", $_[0]) or die "Can't write $_[0]: $!\n"; print $f $_[1]; close $f }
sub mtime { (stat $_[0])[9] // 0 }
sub place { my ($path) = @_; $path =~ s{^~(?=/|$)}{$ENV{HOME}}; realpath($path) // $path }
sub inside { my ($at, $folder) = @_; $at eq $folder || index($at, "$folder/") == 0 }

# Every description: { key, folder, ... }, or { key, wrong }.
sub projects {
  return map {
    my $key = basename($_, ".json");
    my $c = eval { JSON::PP->new->utf8->decode(slurp($_) // "") };
    my $wrong = ref $c ne "HASH" ? "not JSON: " . ($@ =~ s/ at \/.*//sr)
      : !$c->{folder} ? 'no "folder"' : !$c->{app} ? 'no "app"' : !-d place($c->{folder}) ? "no such folder: $c->{folder}" : undef;
    $wrong ? { key => $key, wrong => $wrong } : { %$c, key => $key, folder => place($c->{folder}) };
  } glob("'$data'/*.json");
}

sub project {
  my ($p) = grep { !$_->{wrong} && $_->{folder} eq ($arg // "") } projects();
  answer({ error => "Nothing in $data describes " . ($arg // "it") }) unless $p;
  make_path("$data/$p->{key}");
  return $p;
}

sub work { "$data/$_[0]{key}" }
sub built_app { "$_[0]{folder}/$_[0]{app}" }
sub copied_app { work($_[0]) . "/run/" . basename($_[0]{app}) }
sub built { my ($last) = sort { $b <=> $a } map { mtime($_) } glob("'$_[0]'/Contents/MacOS/*"); $last // 0 }

# The copy's process, or 0. An app opened by hand or by another script is left alone.
sub running { my $at = quotemeta(copied_app($_[0]) . "/Contents/MacOS/"); run("/usr/bin/pgrep", "-f", "^$at") =~ /^(\d+)/ ? $1 + 0 : 0 }

# When its sources last changed.
sub changed_at {
  my ($p) = @_;
  my $last = 0;
  my @from = grep { -e } map { "$p->{folder}/$_" } @{ $p->{sources} // ["Package.swift", "Sources"] };
  File::Find::find({ no_chdir => 1, wanted => sub {
    if (/\/\.[^\/]*$/) { $File::Find::prune = 1; return }
    my $at = mtime($_);
    $last = $at if $at > $last;
  } }, @from) if @from;
  return $last;
}

# A build holds a lock, so one that was killed isn't taken for one that runs.
sub building {
  open(my $lock, "<", work($_[0]) . "/build") or return 0;
  return flock($lock, LOCK_SH | LOCK_NB) ? 0 : 1;
}

sub remembered { my $o = eval { $json->decode(slurp(work($_[0]) . "/last") // "") }; ref $o eq "HASH" ? $o : {} }
sub remember { my ($p, %new) = @_; spill(work($p) . "/last", $json->encode({ %{ remembered($p) }, %new })) }

# What wait watches: process, build, whether the code is newer, whether it is being built, how the last build ended.
sub watched {
  my ($p, $pid) = @_;
  my $built = built(built_app($p));
  return ($pid, $built, $built && changed_at($p) > $built ? 1 : 0, building($p), slurp(work($p) . "/build") || "-");
}

sub describe {
  my ($p) = @_;
  my @watched = watched($p, running($p));
  my ($pid, $built, $changed, $building, $end) = @watched;
  my $last = remembered($p);
  my @sizes = @{ $p->{sizes} // [] };
  my ($size) = grep { defined $last->{size} && $_->{id} eq $last->{size} } @sizes;
  my @screens = map { $_->{name} } @{ $p->{screens} // [] };
  return {
    name => $p->{name} // basename($p->{folder}),
    folder => $p->{folder},
    sizes => \@sizes,
    screens => \@screens,
    size => $size ? $size->{id} : @sizes ? $sizes[0]{id} : undef,
    screen => (grep { $_ eq ($last->{screen} // "") } @screens) ? $last->{screen} : $screens[0],
    running => yes($pid),
    built => $built + 0,
    changed => yes($changed),
    building => yes($building),
    ended => $building || $end eq "-" ? undef : $end,
    canBuild => yes($p->{build}),
    canPicture => yes($p->{picture} && @screens && @sizes),
    mark => "@watched",
  };
}

sub quit {
  my ($p) = @_;
  my $pid = running($p) or return;
  kill "TERM", $pid;
  for (1 .. 60) { return unless kill 0, $pid; sleep 0.05 }
  kill "KILL", $pid;
  sleep 0.2;
}

# { error } or {}. A copy, so a build never writes over the program that runs; on the same disk it takes no room.
sub open_app {
  my ($p, $id) = @_;
  my ($from, $to) = (built_app($p), copied_app($p));
  return { error => "It hasn't been built yet" } unless built($from);
  my ($size) = grep { $_->{id} eq ($id // "") } @{ $p->{sizes} // [] };
  return { error => "No size called $id" } if length($id // "") && !$size;
  quit($p);
  remove_tree(dirname($to));
  make_path(dirname($to));
  system("/bin/cp", "-Rc", $from, $to) == 0 or return { error => "Its app couldn't be copied" };
  my @with = $size ? map { s/\{size\}/$size->{id}/gr } @{ $p->{open} // [] } : ();
  my $said = run("/bin/zsh", "-c", '/usr/bin/open -g -n "$0" ${@:+--args} "$@" 2>&1', $to, @with);
  return { error => $said =~ s/\s+$//r || "It didn't open" } if $?;
  for (1 .. 100) { last if running($p); sleep 0.1 }
  sleep 0.7;
  return { error => "It closed right after it opened" } unless running($p);
  remember($p, $size ? (size => $size->{id}) : ());
  return {};
}

# The width and height in a PNG's header.
sub png_size {
  open(my $f, "<:raw", $_[0]) or return;
  read($f, my $head, 24);
  return length $head == 24 && substr($head, 1, 3) eq "PNG" ? unpack("NN", substr($head, 16)) : ();
}

sub pictures {
  my ($p, $name) = @_;
  my ($screen) = grep { $_->{name} eq ($name // "") } @{ $p->{screens} // [] };
  return { error => "No screen called " . ($name // "that") } unless $screen && $p->{picture};
  my $all = work($p) . "/pictures";
  # A place of its own each time: Herdr keeps an image by its path. The last few stay for a window that still shows them.
  my @old = sort { mtime($b) <=> mtime($a) } grep { -d } glob("'$all'/*");
  remove_tree(@old[2 .. $#old]) if @old > 2;
  my $to = "$all/" . int(time * 1000);
  my (%jobs, %done);
  my @waiting = @{ $p->{sizes} };
  my $at_once = int(run("/usr/sbin/sysctl", "-n", "hw.ncpu") / 2) || 1;
  while (@waiting || %jobs) {
    while (@waiting && keys %jobs < $at_once) {
      my $id = (shift @waiting)->{id};
      my $out = "$to/$id";
      make_path($out);
      my @command = map { $_ eq "{steps}" ? @{ $screen->{steps} // [] } : s/\{size\}/$id/gr =~ s/\{out\}/$out/gr } @{ $p->{picture} };
      my $pid = fork() // return { error => "Its program couldn't be started: $!" };
      if (!$pid) {
        open(STDIN, "<", "/dev/null");
        open(STDOUT, ">", "$out/said") && open(STDERR, ">&", \*STDOUT);
        chdir $p->{folder};
        alarm $PATIENCE;   # outlives exec
        exec("/usr/bin/nice", "-n", "10", @command) or exit 127;
      }
      $jobs{$pid} = [$id, $out];
    }
    my $pid = waitpid(-1, 0);
    last if $pid < 0;
    my ($id, $out) = @{ delete $jobs{$pid} // next };
    my $code = $?;
    my ($file) = sort { mtime($b) <=> mtime($a) } glob("'$out'/*.png");
    my ($w, $h) = $file ? png_size($file) : ();
    my ($said) = map { s/^\s+//r } reverse grep { /\S/ } split /\n/, slurp("$out/said") // "";
    $done{$id} = { size => $id,
      ($code & 127) == 14 ? (error => "It took longer than $PATIENCE seconds")
        : $code ? (error => $said // "Its program ended with an error")
          : !$w ? (error => $said // "Its program made no picture")
            : (file => File::Spec->abs2rel($file, $home), path => $file, w => $w, h => $h, $said ? (said => $said) : ()) };
  }
  remember($p, screen => $name);
  return { screen => $name, pictures => [grep { $_ } map { $done{ $_->{id} } } @{ $p->{sizes} }] };
}

if ($do eq "find") {
  my $folder = defined $arg ? realpath($arg) : undef;
  answer({}) unless defined $folder;
  my ($best, $length) = (undef, 0);
  for my $p (grep { !$_->{wrong} } projects()) {
    for my $at ($p->{folder}, map { place($_) } @{ $p->{shownIn} // [] }) {
      ($best, $length) = ($p, length $at) if length $at > $length && inside($folder, $at);
    }
  }
  answer($best ? { folder => $best->{folder} } : {});
}

if ($do eq "state") { answer(describe(project())) }

if ($do eq "wait") {
  my $p = project();
  my $pid = running($p);
  my $opened = mtime(work($p) . "/last");
  for (my $end = time + 55; time < $end; sleep 0.5) {
    my $now = mtime(work($p) . "/last");
    ($pid, $opened) = (running($p), $now) if $now != $opened || ($pid && !kill(0, $pid));
    last if join(" ", watched($p, $pid)) ne ($rest[0] // "");
  }
  answer(describe($p));
}

if ($do eq "build") {
  my $p = project();
  my $file = work($p) . "/build";
  $p->{build} or die "$p->{key}.json has no \"build\"\n";
  open(my $lock, "+>>", $file) or die "Can't write $file: $!\n";
  # A look at the lock (building) holds it for a moment too.
  for (1 .. 10) { last if flock($lock, LOCK_EX | LOCK_NB); die "It is being built already.\n" if $_ == 10; sleep 0.05 }
  truncate($lock, 0);
  chdir $p->{folder};
  my $failed = system("/usr/bin/nice", "-n", "10", "/bin/zsh", "-lc", $p->{build});
  my $problem = $failed ? "The build failed." : ($rest[0] // "") eq "open" ? open_app($p, $rest[1])->{error} : undef;
  syswrite($lock, $failed ? "failed" : $problem ? "unopened" : "done");
  close $lock;
  exit 0 unless $problem;
  print "\n$problem\n";
  exit 1;
}

if ($do eq "open") { answer(open_app(project(), $rest[0])) }
if ($do eq "quit") { quit(project()); answer({}) }
if ($do eq "pictures") { answer(pictures(project(), $rest[0])) }

if ($do eq "front") {
  my $p = project();
  answer({ error => "It isn't open" }) unless running($p);
  exec("/usr/bin/open", copied_app($p));
}

if ($do eq "list") {
  print map { "$_->{key}.json: " . ($_->{wrong} // $_->{folder}) . "\n" } projects();
  exit 0;
}

die "app.pl find|state|wait|build|open|front|quit|pictures|list\n";
