#!/usr/bin/perl
# usage.pl HOME CACHE_FILE: how many tokens the coding agents on this computer used lately, as JSON.
#
# Read-only: it reads the session logs the agents already keep (Claude Code, Codex, Gemini CLI) and
# Hermes' session table, adds them up per window (last 5 hours, today, last 7 days), per day and per
# model, and prints one JSON object. It sends nothing anywhere.
#
# The logs are big (gigabytes), so what it has read is remembered in CACHE_FILE: for each log, how far
# it got, and for each message the few numbers it needs. A later run reads only what was appended.
# "new" tokens are what the model had to read fresh or wrote (input + output + cache writes); cache
# reads are counted apart, as they would swamp everything else.
use strict;
use warnings;
use JSON::PP;
use POSIX qw(strftime);
use Time::Local qw(timegm timelocal);
use File::Find;

my ($home, $cachef) = @ARGV;
die "usage: usage.pl HOME CACHE_FILE\n" unless $home && $cachef;

my $now = time;
my $cut = $now - 8 * 86400;                  # older than this is never shown
my $json = JSON::PP->new->canonical;

my $cache = {};
if (open my $fh, '<', $cachef) {
  local $/;
  my $text = <$fh>;
  close $fh;
  my $c = eval { $json->decode($text) };
  $cache = $c if ref $c eq 'HASH' && ($c->{v} || 0) == 3;
}
$cache->{v} = 3;
$cache->{$_} ||= {} for qw(files claude codex gemini limits);
my $changed = 0;

sub iso {
  my ($s) = @_;
  return 0 unless defined $s && $s =~ /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)/;
  return timegm($6, $5, $4, $3, $2 - 1, $1);
}

sub short {
  my ($m) = @_;
  $m =~ s/^claude-//;
  $m =~ s/-\d{8}$//;
  return $m;
}

# Anthropic's list prices, US$ per million tokens: [input, output, cache read]. Cache writes cost 1.25x
# input for the 5-minute cache and 2x for the 1-hour one. From platform.claude.com pricing as of
# 2026-11-03; first match wins, so a newer model comes before the family it belongs to.
my @PRICES = (
  [qr/(fable|mythos)-5-2/, 8, 40, 0.20],
  [qr/(fable|mythos)-5-1/, 10, 50, 0.25],
  [qr/(fable|mythos)-5\b/, 10, 50, 1.00],
  [qr/opus-5-5/, 4, 20, 0.20],
  [qr/opus-(5|4-[5-8])\b/, 5, 25, 0.50],
  [qr/opus-4/, 15, 75, 1.50],
  [qr/sonnet-5-5/, 2, 10, 0.10],
  [qr/sonnet-5\b/, 2, 10, 0.20],
  [qr/sonnet-4/, 3, 15, 0.30],
  [qr/haiku-5-5/, 0.10, 0.50, 0.01],
  [qr/haiku-4-5/, 1, 5, 0.10],
);
sub price {
  my ($m) = @_;
  return undef unless defined $m;
  for my $p (@PRICES) { return [@$p[1 .. 3]] if $m =~ $p->[0]; }
  return undef;
}
# What one request's input cost at list price: fresh input, the two cache writes, cache reads. Haiku
# 5.5 charges 5x on every rate for a prompt over 100K tokens.
sub input_usd {
  my ($m, $in, $w5, $w1h, $cr) = @_;
  my $p = price($m) or return undef;
  my $x = $m =~ /haiku-5-5/ && $in + $w5 + $w1h + $cr > 100000 ? 5 : 1;
  return $x * (($in + 1.25 * $w5 + 2 * $w1h) * $p->[0] + $cr * $p->[2]) / 1e6;
}

# Every file under $dir that matches $re and was touched lately.
sub recent {
  my ($dir, $re) = @_;
  my @out;
  return @out unless -d $dir;
  find({ no_chdir => 1, wanted => sub {
    return unless $File::Find::name =~ $re;
    my @st = stat $File::Find::name;
    push @out, $File::Find::name if @st && $st[9] >= $cut;
  } }, $dir);
  return @out;
}

# Reads what was appended to each file since last time, line by line, and hands it to $each.
sub scan {
  my ($files, $each) = @_;
  for my $f (@$files) {
    my @st = stat $f or next;
    my $c = $cache->{files}{$f} ||= { off => 0 };
    $c->{off} = 0 if $st[7] < $c->{off};     # rewritten shorter: start again
    next if $st[7] == $c->{off};
    open my $fh, '<:raw', $f or next;
    seek $fh, $c->{off}, 0;
    my $off = $c->{off};
    while (my $l = <$fh>) {
      last unless substr($l, -1) eq "\n";    # still being written: read it next time
      $off += length $l;
      $each->($l, $c, $f);
    }
    close $fh;
    $c->{off} = $off;
    $changed = 1;
  }
}

# ---- Claude Code: every assistant line carries the message's usage; a message streams as several
# lines with growing output counts, so the last one per message (id + request) wins.
my $claude = $cache->{claude};
my @claude_files = recent("$home/.claude/projects", qr/\.jsonl$/);
# The session a log belongs to: its file name, or for a sub-agent's log the session folder it sits in
# (graft keeps its numbers under the main session's id).
sub claude_session {
  my ($f) = @_;
  return $1 if $f =~ m{/([0-9a-f-]{36})/subagents/};
  return $1 if $f =~ m{([^/]+)\.jsonl$};
  return '';
}
scan(\@claude_files, sub {
  my ($l, $c, $f) = @_;
  my $u = index($l, '"usage":{');
  return if $u < 0 || index($l, '"type":"assistant"') < 0;
  my $s = substr($l, $u, 900);
  my ($in) = $s =~ /"input_tokens":(\d+)/;
  my ($out) = $s =~ /"output_tokens":(\d+)/;
  my ($cw) = $s =~ /"cache_creation_input_tokens":(\d+)/;
  my ($cr) = $s =~ /"cache_read_input_tokens":(\d+)/;
  my ($w1h) = $s =~ /"ephemeral_1h_input_tokens":(\d+)/;
  return unless defined $out;
  ($in, $cw, $cr, $w1h) = map { $_ // 0 } ($in, $cw, $cr, $w1h);
  $w1h = $cw if $w1h > $cw;
  my $w5 = $cw - $w1h;
  my ($model) = $l =~ /"model":"([^"]*)"/;
  return if !$model || $model eq '<synthetic>';
  my ($id) = $l =~ /"id":"(msg_[^"]+)"/;
  my $tp = rindex($l, '"timestamp":"');
  return if $tp < 0;
  my ($ts) = substr($l, $tp, 60) =~ /"timestamp":"([^"]+)"/;
  my $rp = rindex($l, '"requestId":"');
  my ($req) = $rp >= 0 ? substr($l, $rp, 90) =~ /"requestId":"([^"]+)"/ : ();
  my $key = ($id // '') . '|' . ($req // '');
  return if $key eq '|';
  # [time, model, new, out, cache reads, (cost: Hermes only), session, input cost at list price, input tokens]
  my $usd = input_usd($model, $in, $w5, $w1h, $cr);
  $claude->{$key} = [iso($ts), short($model), $in + $cw + $out, $out + 0, $cr + 0, undef, claude_session($f),
    defined $usd ? sprintf('%.8f', $usd) + 0 : undef, $in + $cw + $cr];
});

# ---- Codex: a token_count event after each request; "last" is that request's share, the running
# total tells a repeated event from a new one. It also says how much of the plan's limits are used.
my $codex = $cache->{codex};
my $limits = $cache->{limits};
my @codex_files = recent("$home/.codex/sessions", qr/\.jsonl$/);
scan(\@codex_files, sub {
  my ($l, $c, $f) = @_;
  if (index($l, '"turn_context"') >= 0) {
    $c->{model} = $1 if $l =~ /"model":"([^"]+)"/;
    return;
  }
  return if index($l, '"token_count"') < 0;
  my ($ts) = $l =~ /"timestamp":"([^"]+)"/;
  $ts = iso($ts);
  my $p = index($l, '"last_token_usage":{');
  if ($p >= 0) {
    my ($tot) = $l =~ /"total_token_usage":\{[^}]*?"total_tokens":(\d+)/;
    my $s = substr($l, $p, 400);
    my ($in) = $s =~ /"input_tokens":(\d+)/;
    my ($ca) = $s =~ /"cached_input_tokens":(\d+)/;
    my ($out) = $s =~ /"output_tokens":(\d+)/;
    if (defined $tot && defined $out) {
      $in //= 0;
      $ca //= 0;
      my $fresh = $in > $ca ? $in - $ca : 0;
      $codex->{"$f#$tot"} = [$ts, $c->{model} || 'codex', $fresh + $out, $out + 0, $ca + 0];
    }
  }
  my $r = index($l, '"rate_limits":{');
  if ($r >= 0) {
    my $s = substr($l, $r, 900);
    my ($id) = $s =~ /"limit_id":"([^"]*)"/;
    $id = 'codex' unless defined $id;
    my %lim;
    for my $w (qw(primary secondary)) {
      next unless $s =~ /"$w":\{"used_percent":([\d.]+),"window_minutes":(\d+),"resets_at":(\d+)/;
      $lim{$w} = [$1 + 0, $2 + 0, $3 + 0];
    }
    my ($plan) = $s =~ /"plan_type":"([^"]*)"/;
    my $old = $limits->{$id};
    $limits->{$id} = { ts => $ts, plan => $plan, %lim } if %lim && (!$old || $ts >= $old->{ts});
  }
});

# ---- Gemini CLI: messages with a "tokens" block, rewritten as the chat goes on, so by message id.
my $gemini = $cache->{gemini};
sub gemini_walk {
  my ($x, $depth) = @_;
  return if $depth > 5;
  if (ref $x eq 'ARRAY') { gemini_walk($_, $depth + 1) for @$x; return; }
  return unless ref $x eq 'HASH';
  my $t = $x->{tokens};
  if (ref $t eq 'HASH' && $x->{id} && $x->{timestamp}) {
    my $ca = $t->{cached} || 0;
    my $in = $t->{input} || 0;
    my $out = ($t->{output} || 0) + ($t->{thoughts} || 0);
    $gemini->{$x->{id}} = [iso($x->{timestamp}), $x->{model} || 'gemini', ($in > $ca ? $in - $ca : 0) + $out, $out + 0, $ca + 0];
  }
  gemini_walk($_, $depth + 1) for values %$x;
}
scan([recent("$home/.gemini/tmp", qr{/chats/[^/]+\.jsonl$})], sub {
  my ($l) = @_;
  return if index($l, '"tokens"') < 0;
  my $d = eval { decode_json($l) };
  gemini_walk($d, 0) if $d;
});

# Rows of a read-only query, split on tabs. Nothing when sqlite3 or the table is missing.
sub sqlrows {
  my ($db, $sql) = @_;
  my @rows;
  open my $ph, '-|', 'sqlite3', '-readonly', '-separator', "\t", $db, $sql or return @rows;
  while (my $row = <$ph>) { chomp $row; push @rows, [split /\t/, $row, -1]; }
  close $ph;
  return @rows;
}

# ---- Hermes: running totals per session, per model and task, so a session counts at its last
# activity. Its own cost is kept: it prices at list price and knows which cache each write went to.
# Only a row it left unpriced is priced here, its cache writes taken as 1-hour ones for the turns a
# person types and 5-minute ones for background tasks (its "auto" cache_ttl), unless its config pins one.
my %hermes;
my $hdb = "$home/.hermes/state.db";
my $hermes_found = -f $hdb ? 1 : 0;
if ($hermes_found) {
  my $ttl = 'auto';
  if (open my $fh, '<', "$home/.hermes/config.yaml") {
    while (my $l = <$fh>) { $ttl = lc $1 if $l =~ /^\s+cache_ttl:\s*["']?(\w+)/; }
    close $fh;
  }
  my @rows = sqlrows($hdb, "select u.session_id, coalesce(u.last_seen, s.last_activity_at, s.started_at), u.model, u.task, "
    . "u.input_tokens, u.output_tokens, u.cache_read_tokens, u.cache_write_tokens, "
    . "coalesce(nullif(u.actual_cost_usd, 0), u.estimated_cost_usd, 0) from session_model_usage u "
    . "join sessions s on s.id = u.session_id where coalesce(u.last_seen, s.last_activity_at, s.started_at) > $cut");
  # An older Hermes without that table: one row per session.
  @rows = map { [$_->[0], $_->[1], $_->[2], '', @$_[3 .. 7]] } sqlrows($hdb, "select id, coalesce(last_activity_at, ended_at, started_at), "
    . "model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, coalesce(actual_cost_usd, estimated_cost_usd, 0) "
    . "from sessions where coalesce(last_activity_at, ended_at, started_at) > $cut") unless @rows;
  my %top;
  for my $r (@rows) {
    my ($id, $ts, $model, $task, $in, $out, $cr, $cw, $own) = @$r;
    next unless defined $own && length $ts;
    ($in, $out, $cr, $cw) = map { ($_ || 0) + 0 } ($in, $out, $cr, $cw);
    $ts /= 1000 if $ts > 1e12;
    my $p = price($model);
    my $w = $ttl eq '1h' ? 2 : $ttl eq '5m' ? 1.25 : ($task // '') eq '' ? 2 : 1.25;
    my $usd = $own && $own > 0 ? $own + 0 : $p ? ($in * $p->[0] + $out * $p->[1] + $cr * $p->[2] + $cw * $w * $p->[0]) / 1e6 : 0;
    my $h = $hermes{$id} ||= [0, '', 0, 0, 0, 0];
    $h->[0] = int $ts if $ts > $h->[0];
    $h->[2] += $in + $cw + $out;
    $h->[3] += $out;
    $h->[4] += $cr;
    $h->[5] += $usd;
    my $new = $in + $cw + $out;
    if (!defined $top{$id} || $new > $top{$id}) { $top{$id} = $new; $h->[1] = short($model || 'hermes'); }
  }
}

# ---- graft: each repository it indexed keeps a file per agent session in graft/.cache/session/,
# with the tokens it saved there. The repositories are found from where the agents worked (the
# "cwd" near the top of each log), and their parent folders.
my %dirs;
for my $f (@claude_files, @codex_files) {
  my $c = $cache->{files}{$f} or next;
  unless (defined $c->{cwd}) {
    $c->{cwd} = '';
    if (open my $fh, '<:raw', $f) {
      read $fh, my $head, 262144;
      close $fh;
      $c->{cwd} = $1 if defined $head && $head =~ /"cwd":"([^"]+)"/;
    }
    $changed = 1;
  }
  $dirs{$c->{cwd}} = 1 if $c->{cwd};
}
my (%sessdirs, %walked);
for my $d (keys %dirs) {
  my $x = $d;
  while (length($x) > 1 && !$walked{$x}++) {
    $sessdirs{"$x/graft/.cache/session"} = 1 if -d "$x/graft/.cache/session";
    last if $x eq $home;
    $x =~ s{/[^/]*$}{};
  }
}
# Per Claude Code session, from its own requests at list price: what an input token cost on average
# (its models, cache writes and cache hits folded in), and the model it used most. All sessions
# together stand in for one whose requests are no longer read.
my (%sess_usd, %sess_tok, %sess_models, %all_models);
my ($all_usd, $all_tok) = (0, 0);
for my $r (values %$claude) {
  my ($ts, $m, $new, $out, $crd, undef, $sid, $usd, $tok) = @$r;
  next unless defined $usd && $tok;
  $sess_usd{$sid} += $usd;
  $sess_tok{$sid} += $tok;
  $sess_models{$sid}{$m} += $new;
  $all_models{$m} += $new if $ts >= $now - 7 * 86400;
  if ($ts >= $now - 7 * 86400) { $all_usd += $usd; $all_tok += $tok; }
}
my $all_rate = $all_tok ? $all_usd / $all_tok : undef;
sub session_rate { my ($sid) = @_; return $sid && $sess_tok{$sid} ? $sess_usd{$sid} / $sess_tok{$sid} : $all_rate; }
sub session_model {
  my ($sid) = @_;
  my $h = ($sid && $sess_models{$sid}) || \%all_models;
  my ($m) = sort { $h->{$b} <=> $h->{$a} } keys %$h;
  return $m;
}

my @graft;   # [ts, saved, graft reads, source reads, usd]
for my $sd (keys %sessdirs) {
  opendir(my $dh, $sd) or next;
  for my $n (readdir $dh) {
    next unless $n =~ /\.json$/;
    my @st = stat "$sd/$n" or next;
    next if $st[9] < $now - 7 * 86400;
    open my $fh, '<', "$sd/$n" or next;
    my $text = do { local $/; <$fh> };
    close $fh;
    my $j = eval { decode_json($text) } or next;
    # In dollars the way graft means it, a saved token at what an input token cost in that session,
    # but at list price from the session's own requests: graft's built-in price table is behind
    # (Opus 5.5 at $5, cache reads at 0.1x, 1-hour cache writes at 1.25x).
    my $saved = ($j->{savedTokens} || 0) + 0;
    (my $sid = $n) =~ s/\.json$//;
    my $rate = session_rate($sid);
    my $usd = defined $rate ? $saved * $rate : undef;
    push @graft, [$st[9], $saved, ($j->{graftReads} || 0) + 0, ($j->{sourceReads} || 0) + 0, $usd];
  }
  closedir $dh;
}

# ---- Token Optimizer: its ledgers in trends.db, counted as its own "measured" total does: archived
# tool output it had to expand again comes off that credit (never below zero), compression counts
# when verified, and its estimates (a nudge you followed, a restored checkpoint…) are kept apart.
my ($todb) = grep { -f } (glob("$home/.claude/plugins/data/token-optimizer*/data/trends.db"), "$home/.claude/token-optimizer/trends.db");
my @optimizer;   # [ts, type, tokens, usd as it logged it, usd at the session model's input price]
if ($todb) {
  my $since = strftime('%Y-%m-%dT%H:%M:%S', localtime($now - 7 * 86400));   # it writes local time
  # It prices a token kept out at the input price of the session's model; its logged prices can come
  # from a fallback ($3, an older Sonnet), so the model is taken from the session's own requests.
  my $list = sub {
    my ($sid, $n) = @_;
    my $p = price(session_model($sid));
    return $p ? $n * $p->[0] / 1e6 : undef;
  };
  for my $r (sqlrows($todb, "select timestamp, event_type, tokens_saved, cost_saved_usd, coalesce(session_uuid, session_id, '') "
      . "from savings_events where timestamp >= '$since'")) {
    my $n = ($r->[2] || 0) + 0;
    push @optimizer, [$r->[0], $r->[1], $n, ($r->[3] || 0) + 0, $list->($r->[4], $n)];
  }
  for my $r (sqlrows($todb, "select timestamp, 'compressed:' || feature, original_tokens - compressed_tokens, coalesce(session_uuid, session_id, '') "
      . "from compression_events where (tier is null or tier = 'measured') and verified = 1 and original_tokens > compressed_tokens "
      . "and feature not in ('delta_read', 'structure_map') and timestamp >= '$since'")) {
    my $n = ($r->[2] || 0) + 0;
    push @optimizer, [$r->[0], $r->[1], $n, undef, $list->($r->[3], $n)];
  }
}

# Forget what is too old to be shown, and remember the rest.
for my $name (qw(claude codex gemini)) {
  my $h = $cache->{$name};
  for my $k (keys %$h) {
    if ($h->{$k}[0] < $cut) { delete $h->{$k}; $changed = 1; }
  }
}
for my $f (keys %{ $cache->{files} }) {
  unless (-e $f) { delete $cache->{files}{$f}; $changed = 1; }
}
if ($changed) {
  my $tmp = "$cachef.$$";
  if (open my $fh, '>', $tmp) {
    print $fh $json->encode($cache);
    close $fh;
    rename $tmp, $cachef or unlink $tmp;
  }
}

# ---- add it up
my @lt = localtime $now;
my $midnight = timelocal(0, 0, 0, $lt[3], $lt[4], $lt[5]);
my @days = map { my $t = $midnight - (6 - $_) * 86400 + 3600; { label => strftime('%a', localtime $t), date => strftime('%Y-%m-%d', localtime $t) } } 0 .. 6;

sub sum {
  my ($records, $found, $extra) = @_;
  my %o = (found => $found ? JSON::PP::true : JSON::PP::false);
  return \%o unless $found;
  my %w = (h5 => [0, 0, 0, 0], day => [0, 0, 0, 0], d7 => [0, 0, 0, 0]);   # new, out, cache, messages
  my @by = (0) x 7;
  my (%model, %modelmsgs);
  my ($last, $cost) = (0, 0);
  for my $r (values %$records) {
    my ($ts, $m, $new, $out, $cache, $c) = @$r;
    $last = $ts if $ts > $last;
    next if $ts < $now - 7 * 86400;
    my @in = ('d7');
    unshift @in, 'day' if $ts >= $midnight;
    unshift @in, 'h5' if $ts >= $now - 5 * 3600;
    for my $k (@in) { my $v = $w{$k}; $v->[0] += $new; $v->[1] += $out; $v->[2] += $cache; $v->[3]++; }
    my $i = $ts >= $midnight ? 0 : 1 + int(($midnight - 1 - $ts) / 86400);
    $by[6 - $i] += $new if $i <= 6;
    $model{$m} += $new;
    $modelmsgs{$m}++;
    $cost += $c if defined $c;
  }
  for my $k (keys %w) { $o{$k} = { new => $w{$k}[0], out => $w{$k}[1], cache => $w{$k}[2], msgs => $w{$k}[3] }; }
  $o{days} = [map { { %{ $days[$_] }, new => $by[$_] } } 0 .. 6];
  my @top = sort { $model{$b} <=> $model{$a} } keys %model;
  $o{models} = [map { { name => $_, new => $model{$_}, msgs => $modelmsgs{$_} } } @top[0 .. ($#top > 3 ? 3 : $#top)]];
  $o{last} = $last;
  $o{cost7} = sprintf('%.2f', $cost) + 0 if $extra && $extra eq 'cost';
  return \%o;
}

my %out = (now => $now, providers => {
  claude => sum($claude, -d "$home/.claude/projects"),
  codex => sum($codex, -d "$home/.codex/sessions"),
  gemini => sum($gemini, -d "$home/.gemini/tmp"),
  hermes => sum(\%hermes, $hermes_found, 'cost'),
});

# Codex's limits as of its last answer. A window that ended since has been reset: the number is stale.
my $lim = $limits->{codex} || (sort { $b->{ts} <=> $a->{ts} } values %$limits)[0];
if ($lim && $out{providers}{codex}{found}) {
  my @rows;
  for my $w (qw(primary secondary)) {
    my $x = $lim->{$w} or next;
    my $mins = $x->[1];
    my $label = $mins == 300 ? '5-hour' : $mins == 10080 ? 'Weekly' : $mins == 43200 ? 'Monthly' : $mins % 1440 == 0 ? ($mins / 1440) . '-day' : $mins % 60 == 0 ? ($mins / 60) . '-hour' : "$mins-minute";
    push @rows, { label => $label, used => $x->[0], resets => $x->[2], stale => $x->[2] <= $now ? JSON::PP::true : JSON::PP::false };
  }
  $out{providers}{codex}{limits} = \@rows;
  $out{providers}{codex}{plan} = $lim->{plan};
  $out{providers}{codex}{limitsAt} = $lim->{ts};
}

# ---- what graft and Token Optimizer saved, today and in the last 7 days
my %savings;
if (%sessdirs) {
  my %g = (found => JSON::PP::true);
  for my $k (qw(day d7)) {
    my @in = grep { $k eq 'd7' || $_->[0] >= $midnight } @graft;
    my %s = (saved => 0, sessions => scalar @in, graftReads => 0, sourceReads => 0, usd => 0, unpriced => 0);
    for my $x (@in) {
      $s{saved} += $x->[1]; $s{graftReads} += $x->[2]; $s{sourceReads} += $x->[3];
      if (defined $x->[4]) { $s{usd} += $x->[4]; } else { $s{unpriced} += $x->[1]; }
    }
    $s{usd} = sprintf('%.4f', $s{usd}) + 0;
    $g{$k} = \%s;
  }
  $savings{graft} = \%g;
}
if ($todb) {
  my %estimated = map { $_ => 1 } qw(setup_optimization mcp_cap hint_followed verbosity_steer resume_lean checkpoint_restore
    verbosity_steer_measured codemap_lookup keepwarm_estimated autocompact_window_estimated nudge_followed);
  my %debit = (tool_archive_reexpand => 'tool_archive', delta_read_reread => 'delta_read', bash_archive_reexpand => 'bash_archive');
  my %o = (found => JSON::PP::true);
  for my $k (qw(day d7)) {
    my (%by, %byusd, $est, $estusd, $unpriced);
    ($est, $estusd, $unpriced) = (0, 0, 0);
    for my $x (@optimizer) {
      my ($ts, $type, $n, $logged, $list) = @$x;
      next unless $ts =~ /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)/;
      next if $k eq 'day' && timelocal($6, $5, $4, $3, $2 - 1, $1) < $midnight;
      # Its estimates keep its own price: they are worked out on another basis (a nudge followed is
      # context not re-read, at the cache-read price), which its logged figure already uses.
      if ($estimated{$type}) { $est += $n; $estusd += $logged || 0; next; }
      my $usd = $list // $logged;
      if (!defined $usd) { $unpriced += $n; $usd = 0; }
      my $key = $debit{$type} || $type;
      my $sign = $debit{$type} ? -1 : 1;
      $by{$key} += $sign * $n;
      $byusd{$key} += $sign * $usd;
    }
    my ($saved, $usd) = (0, 0);
    for my $key (keys %by) {   # a credit used up by what was expanded again counts as nothing, not less
      next if $by{$key} <= 0;
      $saved += $by{$key};
      $usd += $byusd{$key} > 0 ? $byusd{$key} : 0;
    }
    $o{$k} = { saved => $saved, estimated => $est, usd => sprintf('%.4f', $usd) + 0,
      estimatedUsd => sprintf('%.4f', $estusd) + 0, unpriced => $unpriced };
  }
  $savings{optimizer} = \%o;
}
$out{savings} = \%savings;

print $json->encode(\%out), "\n";
