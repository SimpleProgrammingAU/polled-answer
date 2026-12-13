# Copyright 2026 Sam Janda
# SPDX-License-Identifier: Apache-2.0

# Counts polls with pref_voting, for the cross-checks (docs/methods/cross-checks.md). It
# reads the polls as JSON on stdin and writes each one's result as JSON on stdout, in the same
# order. Options are numbered from 0, in each poll's order. It decides nothing itself: the
# cross-checks' TypeScript writes each ballot as pref_voting should read it, and compares what this
# gives with the engine's count.

import json
import sys

from pref_voting.c1_methods import copeland
from pref_voting.grade_methods import approval, score_voting
from pref_voting.grade_profiles import GradeProfile
from pref_voting.iterative_methods import instant_runoff_put, instant_runoff_tb
from pref_voting.margin_based_methods import beat_path, ranked_pairs_with_test
from pref_voting.profiles_with_ties import ProfileWithTies
from pref_voting.scoring_methods import borda_for_profile_with_ties, plurality


def ranking(ballot):
    """A ranked ballot as pref_voting's ranking: each option it ranks, by its place from 1. An
    entry is an option, or a list of options ranked equally, which share a place."""
    places = {}
    for place, entry in enumerate(ballot, start=1):
        for option in entry if isinstance(entry, list) else [entry]:
            places[option] = place
    return places


def profile(poll, extended):
    """The poll's ranked ballots as a profile. With `extended`, an option a ballot ranks counts as
    ranked above each it leaves unranked, as the spec versions count them."""
    candidates = list(range(poll["options"]))
    rankings = [ranking(group["ballot"]) for group in poll["ballots"]]
    counts = [group["count"] for group in poll["ballots"]]
    counted = ProfileWithTies(rankings, rcounts=counts, candidates=candidates)
    if extended:
        counted.use_extended_strict_preference()
    return counted


def grades(poll):
    """The poll's scored ballots as a grade profile. Each ballot gives every option a score."""
    candidates = list(range(poll["options"]))
    maps = [{option: score for option, score in group["ballot"]} for group in poll["ballots"]]
    counts = [group["count"] for group in poll["ballots"]]
    used = sorted({score for scores in maps for score in scores.values()})
    return GradeProfile(maps, used or [0], gcounts=counts, candidates=candidates)


def total(value):
    """A sum as a decimal string. pref_voting gives none for an option no ballot grades, which
    happens here only in a poll with no ballots, where every total is 0."""
    return "0" if value is None else str(int(value))


def head_to_head(counted):
    """Each option's head-to-head count over each other option, as decimal strings."""
    return [[str(counted.support(over, under)) for under in counted.candidates] for over in counted.candidates]


def schulze_strength(counted):
    """A defeat's strength as Schulze's spec version 1 orders them: by the winner's head-to-head
    count, then by the loser's, fewer being stronger. With n ballots, w * (n + 1) + (n - l) orders
    a defeat w-l exactly so, as one number."""
    ballots = int(counted.num_voters)

    def strength(winner, loser):
        return counted.support(winner, loser) * (ballots + 1) + (ballots - counted.support(loser, winner))

    return strength


def count(poll):
    method = poll["method"]
    if method == "plurality":
        counted = profile(poll, extended=False)
        scores = counted.plurality_scores()
        return {"winners": plurality(counted), "totals": [total(scores[c]) for c in counted.candidates]}
    if method == "approval":
        counted = GradeProfile(
            [dict(group["ballot"]) for group in poll["ballots"]],
            [0, 1],
            gcounts=[group["count"] for group in poll["ballots"]],
            candidates=list(range(poll["options"])),
        )
        return {"winners": approval(counted), "totals": [total(counted.sum(c)) for c in counted.candidates]}
    if method == "score":
        counted = grades(poll)
        return {"winners": score_voting(counted), "totals": [total(counted.sum(c)) for c in counted.candidates]}
    if method == "instant-runoff":
        counted = profile(poll, extended=False)
        return {
            "winners": instant_runoff_tb(counted, tie_breaker=poll["tieBreaker"]),
            "everyWinner": instant_runoff_put(counted),
        }
    if method == "borda":
        counted = profile(poll, extended=True)
        scores = counted.borda_scores()
        return {
            "winners": borda_for_profile_with_ties(counted),
            "totals": [total(scores[c]) for c in counted.candidates],
        }
    if method == "schulze":
        counted = profile(poll, extended=True)
        return {
            "winners": beat_path(counted, strength_function=schulze_strength(counted)),
            "headToHead": head_to_head(counted),
        }
    if method == "ranked-pairs":
        counted = profile(poll, extended=True)
        return {"winners": ranked_pairs_with_test(counted), "headToHead": head_to_head(counted)}
    if method == "copeland":
        counted = profile(poll, extended=True)
        scores = counted.copeland_scores()
        return {
            "winners": copeland(counted),
            "totals": [total(scores[c]) for c in counted.candidates],
            "headToHead": head_to_head(counted),
        }
    raise ValueError(f"No such method: {method}")


json.dump([count(poll) for poll in json.load(sys.stdin)], sys.stdout)
