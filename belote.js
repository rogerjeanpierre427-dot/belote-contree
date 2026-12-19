(() => {
  "use strict";

  // --- Models ---------------------------------------------------------------
  const SUITS = [
    { id: "PIQUE", symbol: "♠", frenchName: "Pique", isRed: false, sortOrder: 0 },
    { id: "COEUR", symbol: "♥", frenchName: "Cœur", isRed: true, sortOrder: 1 },
    { id: "TREFLE", symbol: "♣", frenchName: "Trèfle", isRed: false, sortOrder: 2 },
    { id: "CARREAU", symbol: "♦", frenchName: "Carreau", isRed: true, sortOrder: 3 },
  ];
  const SUIT_BY_ID = Object.fromEntries(SUITS.map((s) => [s.id, s]));

  const RANKS = [
    { id: "SEPT", label: "7", frenchName: "7", trumpPoints: 0, nonTrumpPoints: 0, toutAtoutPoints: 0, sansAtoutPoints: 0, trumpOrder: 0, nonTrumpOrder: 0 },
    { id: "HUIT", label: "8", frenchName: "8", trumpPoints: 0, nonTrumpPoints: 0, toutAtoutPoints: 0, sansAtoutPoints: 0, trumpOrder: 1, nonTrumpOrder: 1 },
    { id: "DAME", label: "D", frenchName: "Dame", trumpPoints: 3, nonTrumpPoints: 3, toutAtoutPoints: 1, sansAtoutPoints: 3, trumpOrder: 2, nonTrumpOrder: 4 },
    { id: "ROI", label: "R", frenchName: "Roi", trumpPoints: 4, nonTrumpPoints: 4, toutAtoutPoints: 3, sansAtoutPoints: 4, trumpOrder: 3, nonTrumpOrder: 5 },
    { id: "DIX", label: "10", frenchName: "10", trumpPoints: 10, nonTrumpPoints: 10, toutAtoutPoints: 5, sansAtoutPoints: 10, trumpOrder: 4, nonTrumpOrder: 6 },
    { id: "AS", label: "A", frenchName: "As", trumpPoints: 11, nonTrumpPoints: 11, toutAtoutPoints: 6, sansAtoutPoints: 19, trumpOrder: 5, nonTrumpOrder: 7 },
    { id: "NEUF", label: "9", frenchName: "9", trumpPoints: 14, nonTrumpPoints: 0, toutAtoutPoints: 9, sansAtoutPoints: 0, trumpOrder: 6, nonTrumpOrder: 2 },
    { id: "VALET", label: "V", frenchName: "Valet", trumpPoints: 20, nonTrumpPoints: 2, toutAtoutPoints: 14, sansAtoutPoints: 2, trumpOrder: 7, nonTrumpOrder: 3 },
  ];

  const SEATS = {
    SUD: { id: "SUD", displayName: "Vous", team: "NOUS", isHuman: true, next: "OUEST", partner: "NORD" },
    OUEST: { id: "OUEST", displayName: "Marc", team: "EUX", isHuman: false, next: "NORD", partner: "EST" },
    NORD: { id: "NORD", displayName: "Claire", team: "NOUS", isHuman: false, next: "EST", partner: "SUD" },
    EST: { id: "EST", displayName: "Henri", team: "EUX", isHuman: false, next: "SUD", partner: "OUEST" },
  };

  const STANDARD_BID_VALUES = [80, 90, 100, 110, 120, 130, 140, 150, 160];
  const CAPOT_VALUE = 250;
  const TOTAL_ROUND_POINTS = 162;
  const DIX_DE_DER = 10;
  const BELOTE_BONUS = 20;

  const Phase = {
    HOME: "HOME",
    BIDDING: "BIDDING",
    PLAYING: "PLAYING",
    TRICK_PAUSE: "TRICK_PAUSE",
    ROUND_OVER: "ROUND_OVER",
    MATCH_OVER: "MATCH_OVER",
  };

  function makeCard(suit, rank) {
    return {
      id: `${rank.id}_${suit.id}`,
      suit,
      rank,
      shortName: `${rank.label}${suit.symbol}`,
      frenchLabel: `${rank.frenchName} de ${suit.frenchName}`,
    };
  }

  function contractTypeMeta(type) {
    if (type.kind === "SUIT") {
      const s = SUIT_BY_ID[type.suitId];
      return { shortLabel: s.symbol, frenchLabel: s.frenchName, trumpSuitId: s.id };
    }
    if (type.kind === "TA") {
      return { shortLabel: "TA", frenchLabel: "Tout Atout", trumpSuitId: null };
    }
    return { shortLabel: "SA", frenchLabel: "Sans Atout", trumpSuitId: null };
  }

  function contractTypesEqual(a, b) {
    if (!a || !b) return false;
    return a.kind === b.kind && (a.suitId || null) === (b.suitId || null);
  }

  function formatContract(contract) {
    if (!contract) return "";
    const meta = contractTypeMeta(contract.type);
    const baseVal = contract.isCapot ? "Capot" : String(contract.points);
    const base = `${baseVal} ${meta.shortLabel}`;
    if (contract.multiplier === 2) return `${base} (Contré ×2)`;
    if (contract.multiplier === 4) return `${base} (Surcontré ×4)`;
    return base;
  }

  function bidActionBubble(action) {
    if (action.kind === "PASS") return "Passe";
    if (action.kind === "CONTRE") return "Contré !";
    if (action.kind === "SURCONTRE") return "Surcontré !";
    const meta = contractTypeMeta(action.type);
    return action.isCapot ? `Capot ${meta.shortLabel}` : `${action.points} ${meta.shortLabel}`;
  }

  // --- Rules Engine (exact port of BeloteRules.kt) -------------------------
  const BeloteRules = {
    createShuffledDeck() {
      const deck = [];
      for (const suit of SUITS) {
        for (const rank of RANKS) {
          deck.push(makeCard(suit, rank));
        }
      }
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      return deck;
    },

    dealHands() {
      const deck = this.createShuffledDeck();
      return {
        SUD: this.sortHand(deck.slice(0, 8), null),
        OUEST: this.sortHand(deck.slice(8, 16), null),
        NORD: this.sortHand(deck.slice(16, 24), null),
        EST: this.sortHand(deck.slice(24, 32), null),
      };
    },

    cardPoints(card, contractType) {
      if (contractType.kind === "SUIT") {
        return card.suit.id === contractType.suitId ? card.rank.trumpPoints : card.rank.nonTrumpPoints;
      }
      if (contractType.kind === "TA") return card.rank.toutAtoutPoints;
      return card.rank.sansAtoutPoints;
    },

    cardStrength(card, contractType) {
      if (contractType && contractType.kind === "SUIT") {
        return card.suit.id === contractType.suitId ? card.rank.trumpOrder : card.rank.nonTrumpOrder;
      }
      if (contractType && contractType.kind === "TA") return card.rank.trumpOrder;
      return card.rank.nonTrumpOrder;
    },

    sortHand(hand, contractType) {
      const trumpSuitId = contractType ? contractTypeMeta(contractType).trumpSuitId : null;
      return [...hand].sort((a, b) => {
        const groupA = a.suit.id === trumpSuitId ? -1 : a.suit.sortOrder;
        const groupB = b.suit.id === trumpSuitId ? -1 : b.suit.sortOrder;
        if (groupA !== groupB) return groupA - groupB;
        return this.cardStrength(b, contractType) - this.cardStrength(a, contractType);
      });
    },

    trickPoints(plays, contractType, isLastTrick) {
      const base = plays.reduce((sum, p) => sum + this.cardPoints(p.card, contractType), 0);
      return isLastTrick ? base + DIX_DE_DER : base;
    },

    beats(challenger, currentBest, ledSuitId, contractType, trumpSuitId) {
      if (trumpSuitId) {
        const chTrump = challenger.suit.id === trumpSuitId;
        const bestTrump = currentBest.suit.id === trumpSuitId;
        if (chTrump && !bestTrump) return true;
        if (!chTrump && bestTrump) return false;
        if (chTrump && bestTrump) {
          return challenger.rank.trumpOrder > currentBest.rank.trumpOrder;
        }
      }
      if (challenger.suit.id !== ledSuitId) return false;
      if (currentBest.suit.id !== ledSuitId) return true;
      return this.cardStrength(challenger, contractType) > this.cardStrength(currentBest, contractType);
    },

    determineTrickWinner(plays, contractType) {
      const ledSuitId = plays[0].card.suit.id;
      const trumpSuitId = contractTypeMeta(contractType).trumpSuitId;
      let best = plays[0];
      for (let i = 1; i < plays.length; i++) {
        if (this.beats(plays[i].card, best.card, ledSuitId, contractType, trumpSuitId)) {
          best = plays[i];
        }
      }
      return best.seat;
    },

    getLegalCards(hand, seatId, currentTrick, contractType) {
      if (!hand.length) return [];
      if (!currentTrick.length) return hand;

      const ledSuitId = currentTrick[0].card.suit.id;
      const sameSuit = hand.filter((c) => c.suit.id === ledSuitId);

      if (contractType.kind === "SA") {
        return sameSuit.length ? sameSuit : hand;
      }

      if (contractType.kind === "TA") {
        if (!sameSuit.length) return hand;
        const highestLed = Math.max(
          ...currentTrick.filter((p) => p.card.suit.id === ledSuitId).map((p) => p.card.rank.trumpOrder)
        );
        const higher = sameSuit.filter((c) => c.rank.trumpOrder > highestLed);
        return higher.length ? higher : sameSuit;
      }

      // SuitContract
      const trumpSuitId = contractType.suitId;
      if (ledSuitId === trumpSuitId) {
        if (!sameSuit.length) return hand;
        const highestTrump = Math.max(
          ...currentTrick.filter((p) => p.card.suit.id === trumpSuitId).map((p) => p.card.rank.trumpOrder)
        );
        const higher = sameSuit.filter((c) => c.rank.trumpOrder > highestTrump);
        return higher.length ? higher : sameSuit;
      }

      if (sameSuit.length) return sameSuit;

      const currentWinner = this.determineTrickWinner(currentTrick, contractType);
      if (SEATS[currentWinner].team === SEATS[seatId].team) {
        return hand;
      }

      const myTrumps = hand.filter((c) => c.suit.id === trumpSuitId);
      if (!myTrumps.length) return hand;

      const trumpsInTrick = currentTrick.filter((p) => p.card.suit.id === trumpSuitId);
      if (!trumpsInTrick.length) return myTrumps;

      const highestTrump = Math.max(...trumpsInTrick.map((p) => p.card.rank.trumpOrder));
      const higherTrumps = myTrumps.filter((c) => c.rank.trumpOrder > highestTrump);
      return higherTrumps.length ? higherTrumps : hand;
    },

    findBeloteHolder(hands, contractType) {
      const trumpSuitId = contractTypeMeta(contractType).trumpSuitId;
      if (!trumpSuitId) return null;
      for (const [seatId, cards] of Object.entries(hands)) {
        const hasRoi = cards.some((c) => c.suit.id === trumpSuitId && c.rank.id === "ROI");
        const hasDame = cards.some((c) => c.suit.id === trumpSuitId && c.rank.id === "DAME");
        if (hasRoi && hasDame) return seatId;
      }
      return null;
    },

    isBeloteCard(card, contractType) {
      const trumpSuitId = contractTypeMeta(contractType).trumpSuitId;
      if (!trumpSuitId) return false;
      return card.suit.id === trumpSuitId && (card.rank.id === "ROI" || card.rank.id === "DAME");
    },

    minimumNextBid(currentContract) {
      if (!currentContract) return 80;
      if (currentContract.multiplier > 1 || currentContract.isCapot) return null;
      const next = currentContract.points + 10;
      return next <= 160 ? next : CAPOT_VALUE;
    },

    canContre(seatId, contract) {
      return !!contract && contract.multiplier === 1 && SEATS[contract.bidder].team !== SEATS[seatId].team;
    },

    canSurcontre(seatId, contract) {
      return !!contract && contract.multiplier === 2 && SEATS[contract.bidder].team === SEATS[seatId].team;
    },

    canRaiseBid(contract) {
      return !contract || (contract.multiplier === 1 && !contract.isCapot);
    },

    scoreRound({
      roundNumber,
      contract,
      usCardPoints,
      themCardPoints,
      usTricks,
      themTricks,
      beloteTeam,
      currentUsMatchScore,
      currentThemMatchScore,
    }) {
      const usBelote = beloteTeam === "NOUS" ? BELOTE_BONUS : 0;
      const themBelote = beloteTeam === "EUX" ? BELOTE_BONUS : 0;

      const takerIsUs = SEATS[contract.bidder].team === "NOUS";
      const takerCardPoints = takerIsUs ? usCardPoints : themCardPoints;
      const takerBelote = takerIsUs ? usBelote : themBelote;
      const takerTricks = takerIsUs ? usTricks : themTricks;
      const defenderCardPoints = takerIsUs ? themCardPoints : usCardPoints;
      const defenderBelote = takerIsUs ? themBelote : usBelote;
      const defenderTricks = takerIsUs ? themTricks : usTricks;

      const isCapotByTaker = takerTricks === 8;
      const isCapotByDefender = defenderTricks === 8;

      let succeeded;
      if (contract.isCapot) {
        succeeded = isCapotByTaker;
      } else {
        const takerTotal = takerCardPoints + takerBelote;
        const defenderTotal = defenderCardPoints + defenderBelote;
        succeeded = takerTotal >= contract.points && takerTotal > defenderTotal;
      }

      const mult = contract.multiplier;
      let takerAdded = 0;
      let defenderAdded = 0;

      if (succeeded) {
        if (contract.isCapot) {
          takerAdded = (250 + CAPOT_VALUE) * mult + takerBelote;
          defenderAdded = defenderBelote;
        } else if (isCapotByTaker) {
          takerAdded = (250 + contract.points) * mult + takerBelote;
          defenderAdded = defenderBelote;
        } else if (mult > 1) {
          takerAdded = (TOTAL_ROUND_POINTS + contract.points) * mult + takerBelote;
          defenderAdded = defenderBelote;
        } else {
          takerAdded = takerCardPoints + contract.points + takerBelote;
          defenderAdded = defenderCardPoints + defenderBelote;
        }
      } else {
        const baseFail = isCapotByDefender ? 250 : TOTAL_ROUND_POINTS;
        takerAdded = takerBelote;
        defenderAdded = (baseFail + contract.points) * mult + defenderBelote;
      }

      const usAdded = takerIsUs ? takerAdded : defenderAdded;
      const themAdded = takerIsUs ? defenderAdded : takerAdded;

      return {
        roundNumber,
        contract,
        usCardPoints,
        themCardPoints,
        usTricks,
        themTricks,
        beloteTeam,
        contractSucceeded: succeeded,
        isCapotAchieved: isCapotByTaker || isCapotByDefender,
        usScoreAdded: usAdded,
        themScoreAdded: themAdded,
        totalUsScore: currentUsMatchScore + usAdded,
        totalThemScore: currentThemMatchScore + themAdded,
      };
    },
  };

  // --- Bot AI (exact port of BeloteBotAi.kt) --------------------------------
  const BeloteBotAi = {
    evaluateHandForContract(hand, type) {
      if (type.kind === "SUIT") {
        const trumps = hand.filter((c) => c.suit.id === type.suitId);
        if (trumps.length < 3) return 0;
        const hasValet = trumps.some((c) => c.rank.id === "VALET");
        const hasNeuf = trumps.some((c) => c.rank.id === "NEUF");
        const hasAs = trumps.some((c) => c.rank.id === "AS");
        const hasDix = trumps.some((c) => c.rank.id === "DIX");
        const hasBelote = trumps.some((c) => c.rank.id === "ROI") && trumps.some((c) => c.rank.id === "DAME");
        if (!hasValet && !hasNeuf && trumps.length < 4) return 45;

        let score = 40;
        if (hasValet) score += 26;
        if (hasNeuf) score += 18;
        if (hasAs) score += 12;
        if (hasDix) score += 7;
        if (hasBelote) score += 18;
        score += (trumps.length - 3) * 16;

        for (const s of SUITS) {
          if (s.id === type.suitId) continue;
          const cards = hand.filter((c) => c.suit.id === s.id);
          if (cards.some((c) => c.rank.id === "AS")) score += 12;
          if (cards.some((c) => c.rank.id === "DIX") && cards.length >= 2) score += 6;
          if (!cards.length && trumps.length >= 3) score += 8;
        }
        return score;
      }

      if (type.kind === "TA") {
        const valets = hand.filter((c) => c.rank.id === "VALET").length;
        const neufs = hand.filter((c) => c.rank.id === "NEUF").length;
        if (valets < 2) return 0;
        const protectedNeufs = SUITS.filter((s) =>
          hand.some((c) => c.suit.id === s.id && c.rank.id === "VALET") &&
          hand.some((c) => c.suit.id === s.id && c.rank.id === "NEUF")
        ).length;
        return 42 + valets * 20 + neufs * 8 + protectedNeufs * 10;
      }

      // SA
      const aces = hand.filter((c) => c.rank.id === "AS").length;
      if (aces < 3) return 0;
      const backedTens = SUITS.filter((s) =>
        hand.some((c) => c.suit.id === s.id && c.rank.id === "AS") &&
        hand.some((c) => c.suit.id === s.id && c.rank.id === "DIX")
      ).length;
      return 40 + aces * 20 + backedTens * 12;
    },

    evaluatePartnerSupport(hand, type) {
      if (type.kind === "SUIT") {
        const trumps = hand.filter((c) => c.suit.id === type.suitId);
        let extra = 0;
        if (trumps.some((c) => c.rank.id === "VALET")) extra += 20;
        if (trumps.some((c) => c.rank.id === "NEUF")) extra += 15;
        if (trumps.some((c) => c.rank.id === "ROI") && trumps.some((c) => c.rank.id === "DAME")) extra += 20;
        const sideAces = hand.filter((c) => c.suit.id !== type.suitId && c.rank.id === "AS").length;
        return extra + sideAces * 10;
      }
      if (type.kind === "TA") return hand.filter((c) => c.rank.id === "VALET").length * 15;
      return hand.filter((c) => c.rank.id === "AS").length * 15;
    },

    evaluateDefensivePower(hand, type) {
      if (type.kind === "SUIT") {
        const trumps = hand.filter((c) => c.suit.id === type.suitId);
        let power = 0;
        if (trumps.some((c) => c.rank.id === "VALET")) power += 32;
        if (trumps.some((c) => c.rank.id === "NEUF") && trumps.length >= 2) power += 24;
        if (trumps.length >= 4) power += 20;
        const sideAces = hand.filter((c) => c.suit.id !== type.suitId && c.rank.id === "AS").length;
        return power + sideAces * 14;
      }
      if (type.kind === "TA") return hand.filter((c) => c.rank.id === "VALET").length * 28;
      return hand.filter((c) => c.rank.id === "AS").length * 26;
    },

    chooseBid(seatId, hand, currentContract, allowTaSa) {
      if (currentContract && currentContract.multiplier === 2) {
        if (BeloteRules.canSurcontre(seatId, currentContract)) {
          const strength = this.evaluateHandForContract(hand, currentContract.type);
          if (strength >= currentContract.points + 35) return { kind: "SURCONTRE" };
        }
        return { kind: "PASS" };
      }

      if (currentContract && BeloteRules.canContre(seatId, currentContract)) {
        const defensePower = this.evaluateDefensivePower(hand, currentContract.type);
        if (defensePower >= 65 && currentContract.points >= 100) return { kind: "CONTRE" };
        if (defensePower >= 82 && currentContract.points >= 80) return { kind: "CONTRE" };
      }

      const candidates = SUITS.map((s) => ({ kind: "SUIT", suitId: s.id }));
      if (allowTaSa) {
        candidates.push({ kind: "TA" }, { kind: "SA" });
      }

      if (currentContract && SEATS[currentContract.bidder].team === SEATS[seatId].team) {
        const supportValue = this.evaluatePartnerSupport(hand, currentContract.type);
        const targetBid = currentContract.points + supportValue;
        const nextMin = BeloteRules.minimumNextBid(currentContract);
        if (nextMin !== null && supportValue >= 20 && nextMin <= targetBid && nextMin <= 140) {
          const bidVal = Math.max(nextMin, Math.min(150, Math.floor(targetBid / 10) * 10));
          return { kind: "BID", points: bidVal, type: currentContract.type, isCapot: false };
        }
        return { kind: "PASS" };
      }

      let bestType = null;
      let bestEstimate = 0;
      for (const t of candidates) {
        const est = this.evaluateHandForContract(hand, t);
        if (est > bestEstimate) {
          bestEstimate = est;
          bestType = t;
        }
      }

      if (!bestType) return { kind: "PASS" };
      const minBid = BeloteRules.minimumNextBid(currentContract);
      if (minBid === null) return { kind: "PASS" };

      const maxWilling = Math.min(150, Math.floor(bestEstimate / 10) * 10);
      if (bestEstimate >= 165 && minBid <= CAPOT_VALUE && !currentContract) {
        return { kind: "BID", points: 150, type: bestType, isCapot: false };
      }
      if (maxWilling >= minBid && maxWilling >= 80) {
        const level = !currentContract ? Math.min(110, maxWilling) : minBid;
        return { kind: "BID", points: level, type: bestType, isCapot: false };
      }
      return { kind: "PASS" };
    },

    isMasterCard(card, contractType, playedCards) {
      const myStrength = BeloteRules.cardStrength(card, contractType);
      return !RANKS.some((otherRank) => {
        const other = makeCard(card.suit, otherRank);
        return BeloteRules.cardStrength(other, contractType) > myStrength &&
          !playedCards.some((p) => p.id === other.id);
      });
    },

    chooseLeadCard(legal, trumpSuitId, contractType, playedCards, isDeclarerTeam) {
      if (isDeclarerTeam && trumpSuitId) {
        const myTrumps = legal.filter((c) => c.suit.id === trumpSuitId);
        const playedTrumps = playedCards.filter((c) => c.suit.id === trumpSuitId).length;
        if (playedTrumps + myTrumps.length < 8 && myTrumps.length) {
          const masterTrump = myTrumps.find((c) => this.isMasterCard(c, contractType, playedCards));
          if (masterTrump) return masterTrump;
        }
      }

      const nonTrumps = legal.filter((c) => c.suit.id !== trumpSuitId);
      const masterSide = nonTrumps.find((c) => this.isMasterCard(c, contractType, playedCards));
      if (masterSide) return masterSide;

      const safeNonTrumps = nonTrumps.filter((c) => c.rank.id !== "DIX");
      if (safeNonTrumps.length) {
        return [...safeNonTrumps].sort(
          (a, b) =>
            (BeloteRules.cardPoints(a, contractType) * 10 + a.rank.nonTrumpOrder) -
            (BeloteRules.cardPoints(b, contractType) * 10 + b.rank.nonTrumpOrder)
        )[0];
      }

      return [...legal].sort(
        (a, b) => BeloteRules.cardPoints(a, contractType) - BeloteRules.cardPoints(b, contractType)
      )[0];
    },

    chooseCard(seatId, hand, currentTrick, contract, completedTricks) {
      const legal = BeloteRules.getLegalCards(hand, seatId, currentTrick, contract.type);
      if (legal.length === 1) return legal[0];

      const trumpSuitId = contractTypeMeta(contract.type).trumpSuitId;
      const playedCards = [
        ...completedTricks.flatMap((t) => t.plays.map((p) => p.card)),
        ...currentTrick.map((p) => p.card),
      ];
      const isDeclarerTeam = SEATS[seatId].team === SEATS[contract.bidder].team;

      if (!currentTrick.length) {
        return this.chooseLeadCard(legal, trumpSuitId, contract.type, playedCards, isDeclarerTeam);
      }

      const currentWinner = BeloteRules.determineTrickWinner(currentTrick, contract.type);
      const partnerWinning = SEATS[currentWinner].team === SEATS[seatId].team;
      const isLastToPlay = currentTrick.length === 3;

      const winningCandidates = legal.filter((card) => {
        const simulated = [...currentTrick, { seat: seatId, card }];
        return BeloteRules.determineTrickWinner(simulated, contract.type) === seatId;
      });

      if (partnerWinning) {
        const partnerCard = currentTrick.find((p) => p.seat === currentWinner).card;
        const partnerSafe = isLastToPlay || this.isMasterCard(partnerCard, contract.type, playedCards);
        if (partnerSafe) {
          const nonTrumps = legal.filter((c) => c.suit.id !== trumpSuitId);
          const pool = nonTrumps.length ? nonTrumps : legal;
          return [...pool].sort((a, b) => {
            const scoreA = (a.suit.id === trumpSuitId && (a.rank.id === "VALET" || a.rank.id === "NEUF")) ? -10 : BeloteRules.cardPoints(a, contract.type);
            const scoreB = (b.suit.id === trumpSuitId && (b.rank.id === "VALET" || b.rank.id === "NEUF")) ? -10 : BeloteRules.cardPoints(b, contract.type);
            return scoreB - scoreA;
          })[0];
        }
        return [...legal].sort(
          (a, b) =>
            (BeloteRules.cardPoints(a, contract.type) * 10 + BeloteRules.cardStrength(a, contract.type)) -
            (BeloteRules.cardPoints(b, contract.type) * 10 + BeloteRules.cardStrength(b, contract.type))
        )[0];
      }

      if (winningCandidates.length) {
        const nonTrumpWinners = winningCandidates.filter((c) => c.suit.id !== trumpSuitId);
        const preferred = nonTrumpWinners.length ? nonTrumpWinners : winningCandidates;
        return [...preferred].sort(
          (a, b) => BeloteRules.cardStrength(a, contract.type) - BeloteRules.cardStrength(b, contract.type)
        )[0];
      }

      return [...legal].sort((a, b) => {
        const sA = (a.suit.id === trumpSuitId ? 100 : 0) + BeloteRules.cardPoints(a, contract.type) * 10 + BeloteRules.cardStrength(a, contract.type);
        const sB = (b.suit.id === trumpSuitId ? 100 : 0) + BeloteRules.cardPoints(b, contract.type) * 10 + BeloteRules.cardStrength(b, contract.type);
        return sA - sB;
      })[0];
    },
  };

  // --- Local Tactical Coach -------------------------------------------------
  function buildCoachAdvice(state) {
    const hand = state.hands.SUD || [];
    if (state.phase === Phase.BIDDING) {
      const rec = BeloteBotAi.chooseBid("SUD", hand, state.currentContract, state.settings.allowTaSa);
      const decisionLine =
        rec.kind === "PASS" ? "Passer"
          : rec.kind === "CONTRE" ? "Contrer ×2 !"
            : rec.kind === "SURCONTRE" ? "Surcontrer ×4 !"
              : `Annoncer ${bidActionBubble(rec)}`;

      const candidates = SUITS.map((s) => ({ kind: "SUIT", suitId: s.id }));
      if (state.settings.allowTaSa) candidates.push({ kind: "TA" }, { kind: "SA" });
      const evals = candidates
        .map((t) => ({ t, pts: BeloteBotAi.evaluateHandForContract(hand, t), meta: contractTypeMeta(t) }))
        .sort((a, b) => b.pts - a.pts);

      const best = evals[0];
      const aces = hand.filter((c) => c.rank.id === "AS").map((c) => c.shortName);
      const belotes = SUITS.filter((s) =>
        hand.some((c) => c.suit.id === s.id && c.rank.id === "ROI") &&
        hand.some((c) => c.suit.id === s.id && c.rank.id === "DAME")
      ).map((s) => s.symbol);

      const pointsList = [
        `Meilleur potentiel de votre main : ~${best.pts} pts en ${best.meta.frenchLabel} (${best.meta.shortLabel}).`,
        aces.length ? `As en main : ${aces.join(", ")} (reprises sûres hors atout).` : "Aucun As latéral : prudence sur les contrats élevés.",
      ];
      if (belotes.length) {
        pointsList.push(`Belote-Rebelote potentielle en ${belotes.join(", ")} (+20 pts imprenables).`);
      }

      const riskPlan = rec.kind === "PASS"
        ? "Conservez l'information et laissez Claire (Nord) ou les adversaires s'engager."
        : "Si l'enchère est prise, entamez ou prenez la main pour faire tomber les atouts adverses dès le début.";

      return `1. **Décision recommandée** : « ${decisionLine} »\n\n2. **Analyse tactique** :\n• ${pointsList.join("\n• ")}\n\n3. **Plan / Risque** :\n${riskPlan}`;
    }

    if ((state.phase === Phase.PLAYING || state.phase === Phase.TRICK_PAUSE) && state.currentContract) {
      const contract = state.currentContract;
      const legal = BeloteRules.getLegalCards(hand, "SUD", state.currentTrick, contract.type);
      const recommended = state.currentTurn === "SUD"
        ? BeloteBotAi.chooseCard("SUD", hand, state.currentTrick, contract, state.completedTricks)
        : legal[0];
      const meta = contractTypeMeta(contract.type);
      const trumpSuitId = meta.trumpSuitId;
      const playedCards = [
        ...state.completedTricks.flatMap((t) => t.plays.map((p) => p.card)),
        ...state.currentTrick.map((p) => p.card),
      ];

      const isMaster = recommended ? BeloteBotAi.isMasterCard(recommended, contract.type, playedCards) : false;
      const declarerUs = SEATS[contract.bidder].team === "NOUS";
      const targetPts = contract.isCapot ? 250 : contract.points;

      const reasons = [];
      reasons.push(`Contrat : ${formatContract(contract)} (${declarerUs ? "NOUS prenons" : "EUX prennent"}).`);
      reasons.push(`Score actuel de la donne : NOUS ${state.usRoundPoints} pts vs EUX ${state.themRoundPoints} pts (objectif ${targetPts} pts).`);
      if (recommended) {
        if (isMaster) {
          reasons.push(`${recommended.frenchLabel} est actuellement maître dans sa couleur.`);
        } else if (trumpSuitId && recommended.suit.id === trumpSuitId) {
          reasons.push(`${recommended.frenchLabel} est un atout utile pour contrôler le pli.`);
        } else {
          reasons.push(`Parmi vos ${legal.length} carte(s) légale(s), ${recommended.frenchLabel} préserve au mieux vos cartes maîtresses.`);
        }
      }

      const plan = declarerUs
        ? "Équipe preneuse : nettoyez les atouts adverses si vous êtes maître puis déroulez vos As et 10 protégés."
        : "En défense : faites couper le preneur ou sauvegardez vos 10 pour faire chuter le contrat.";

      return `1. **Décision recommandée** : Jouer **${recommended ? recommended.frenchLabel : "carte légale"}**\n\n2. **Analyse tactique** :\n• ${reasons.join("\n• ")}\n\n3. **Plan pour la suite** :\n${plan}`;
    }

    if (state.roundSummary) {
      const s = state.roundSummary;
      const outcome = s.contractSucceeded ? "RÉUSSI" : "CHUTÉ";
      const takerUs = SEATS[s.contract.bidder].team === "NOUS";
      const lesson = s.contractSucceeded
        ? (takerUs ? "Belle maîtrise des atouts et des points de carte." : "L'adversaire a rentabilisé son contrat : surveillez les coupes et les appels du partenaire.")
        : (takerUs ? "Le contrat était trop ambitieux face à la distribution adverse." : "Excellente défense ! La chute rapporte gros grâce au balayage des 162 points.");
      return `1. **Bilan de la donne #${s.roundNumber}** : Contrat ${formatContract(s.contract)} **${outcome}**\n\n2. **Comptage** :\n• Plis : NOUS ${s.usTricks} (${s.usCardPoints} pts) vs EUX ${s.themTricks} (${s.themCardPoints} pts)\n• Score ajouté : NOUS +${s.usScoreAdded} / EUX +${s.themScoreAdded}\n\n3. **Enseignement clé** :\n${lesson}`;
    }

    return "Démarrez ou poursuivez une donne pour obtenir une analyse tactique en direct.";
  }

  // --- Settings Persistence -------------------------------------------------
  const SETTINGS_KEY = "belote_contree_settings_v1";
  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          targetScore: [1000, 1500, 2000].includes(parsed.targetScore) ? parsed.targetScore : 1000,
          allowTaSa: typeof parsed.allowTaSa === "boolean" ? parsed.allowTaSa : true,
          fastMode: typeof parsed.fastMode === "boolean" ? parsed.fastMode : false,
        };
      }
    } catch (_) {}
    return { targetScore: 1000, allowTaSa: true, fastMode: false };
  }

  function saveSettings(settings) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (_) {}
  }

  // --- Application State ----------------------------------------------------
  const state = {
    phase: Phase.HOME,
    settings: loadSettings(),
    roundNumber: 1,
    dealer: "EST",
    currentTurn: "SUD",
    hands: {},
    bidHistory: [],
    latestSpeech: {},
    currentContract: null,
    consecutivePasses: 0,
    surcontreResponsesRemaining: 0,
    currentTrick: [],
    completedTricks: [],
    lastTrick: null,
    trickWinnerHighlight: null,
    usRoundPoints: 0,
    themRoundPoints: 0,
    usTricksWon: 0,
    themTricksWon: 0,
    usMatchScore: 0,
    themMatchScore: 0,
    beloteHolder: null,
    beloteProgress: 0,
    bannerMessage: null,
    roundSummary: null,
    statusHint: "",
    // UI bidding controls
    selectedBidValue: 80,
    selectedBidType: { kind: "SUIT", suitId: "COEUR" },
  };

  let turnTimer = null;
  let bannerTimer = null;

  function clearTurnTimer() {
    if (turnTimer) {
      clearTimeout(turnTimer);
      turnTimer = null;
    }
  }

  function hasActiveMatch() {
    return Object.keys(state.hands).length > 0 && state.phase !== Phase.MATCH_OVER;
  }

  function showBanner(msg) {
    clearTimeout(bannerTimer);
    state.bannerMessage = msg;
    render();
    bannerTimer = setTimeout(() => {
      state.bannerMessage = null;
      render();
    }, 2300);
  }

  // --- Game Flow ------------------------------------------------------------
  function startNewMatch() {
    clearTurnTimer();
    closeAllDialogs();
    startRound({
      roundNumber: 1,
      dealer: "EST",
      usMatchScore: 0,
      themMatchScore: 0,
    });
  }

  function startNextRound() {
    clearTurnTimer();
    closeAllDialogs();
    startRound({
      roundNumber: state.roundNumber + 1,
      dealer: SEATS[state.dealer].next,
      usMatchScore: state.usMatchScore,
      themMatchScore: state.themMatchScore,
    });
  }

  function startRound({ roundNumber, dealer, usMatchScore, themMatchScore }) {
    const firstSpeaker = SEATS[dealer].next;
    state.phase = Phase.BIDDING;
    state.roundNumber = roundNumber;
    state.dealer = dealer;
    state.currentTurn = firstSpeaker;
    state.hands = BeloteRules.dealHands();
    state.bidHistory = [];
    state.latestSpeech = {};
    state.currentContract = null;
    state.consecutivePasses = 0;
    state.surcontreResponsesRemaining = 0;
    state.currentTrick = [];
    state.completedTricks = [];
    state.lastTrick = null;
    state.trickWinnerHighlight = null;
    state.usRoundPoints = 0;
    state.themRoundPoints = 0;
    state.usTricksWon = 0;
    state.themTricksWon = 0;
    state.usMatchScore = usMatchScore;
    state.themMatchScore = themMatchScore;
    state.beloteHolder = null;
    state.beloteProgress = 0;
    state.roundSummary = null;
    state.selectedBidValue = 80;
    if (!state.settings.allowTaSa && state.selectedBidType.kind !== "SUIT") {
      state.selectedBidType = { kind: "SUIT", suitId: "COEUR" };
    }
    state.statusHint = SEATS[firstSpeaker].isHuman
      ? "À vous d'enchérir"
      : `${SEATS[firstSpeaker].displayName} réfléchit…`;
    render();
    scheduleNextBotActionIfNeeded();
  }

  function goHome() {
    clearTurnTimer();
    closeAllDialogs();
    state.phase = Phase.HOME;
    render();
  }

  function resumeGame() {
    if (!hasActiveMatch()) {
      startNewMatch();
      return;
    }
    if (state.roundSummary) {
      state.phase = Phase.ROUND_OVER;
    } else if (
      state.currentContract &&
      state.completedTricks.length < 8 &&
      state.surcontreResponsesRemaining === 0 &&
      state.consecutivePasses >= 3
    ) {
      state.phase = Phase.PLAYING;
    } else if (state.currentTrick.length || state.completedTricks.length) {
      state.phase = Phase.PLAYING;
    } else {
      state.phase = Phase.BIDDING;
    }
    render();
    scheduleNextBotActionIfNeeded();
  }

  function applyBidAction(seatId, action) {
    if (state.phase !== Phase.BIDDING || state.currentTurn !== seatId) return;

    state.bidHistory.push({ seat: seatId, action });
    state.latestSpeech[seatId] = bidActionBubble(action);

    if (state.surcontreResponsesRemaining > 0) {
      if (action.kind === "SURCONTRE") {
        state.currentContract = { ...state.currentContract, multiplier: 4 };
        state.surcontreResponsesRemaining = 0;
        showBanner(`Surcontré ×4 ! ${formatContract(state.currentContract)}`);
        beginPlayPhase();
      } else {
        const remaining = state.surcontreResponsesRemaining - 1;
        if (remaining <= 0) {
          state.surcontreResponsesRemaining = 0;
          beginPlayPhase();
        } else {
          const nextSeat = SEATS[seatId].partner;
          state.surcontreResponsesRemaining = remaining;
          state.currentTurn = nextSeat;
          state.statusHint = SEATS[nextSeat].isHuman
            ? "Surcontrer ou passer ?"
            : `${SEATS[nextSeat].displayName} décide…`;
          render();
          scheduleNextBotActionIfNeeded();
        }
      }
      return;
    }

    if (action.kind === "BID") {
      const minAllowed = BeloteRules.minimumNextBid(state.currentContract);
      if (minAllowed === null || action.points < minAllowed) return;
      state.currentContract = {
        bidder: seatId,
        type: action.type,
        points: action.points,
        isCapot: !!action.isCapot,
        multiplier: 1,
        contrer: null,
      };
      state.consecutivePasses = 0;
      const nextSeat = SEATS[seatId].next;
      state.currentTurn = nextSeat;
      state.statusHint = SEATS[nextSeat].isHuman
        ? "À vous d'enchérir"
        : `${SEATS[nextSeat].displayName} réfléchit…`;
      syncSelectedBidValue();
      render();
      scheduleNextBotActionIfNeeded();
      return;
    }

    if (action.kind === "CONTRE") {
      if (!BeloteRules.canContre(seatId, state.currentContract)) return;
      state.currentContract = { ...state.currentContract, multiplier: 2, contrer: seatId };
      const firstResponder = state.currentContract.bidder;
      state.surcontreResponsesRemaining = 2;
      state.currentTurn = firstResponder;
      state.statusHint = SEATS[firstResponder].isHuman
        ? "Contré ! Surcontrer ou passer ?"
        : `${SEATS[firstResponder].displayName} répond au contre…`;
      showBanner(`${SEATS[seatId].displayName} contre le contrat ! (×2)`);
      render();
      scheduleNextBotActionIfNeeded();
      return;
    }

    if (action.kind === "PASS") {
      state.consecutivePasses += 1;
      if (!state.currentContract && state.consecutivePasses >= 4) {
        state.statusHint = "4 passes — nouvelle distribution…";
        showBanner("Tout le monde passe — nouvelle donne !");
        render();
        clearTurnTimer();
        turnTimer = setTimeout(() => {
          startRound({
            roundNumber: state.roundNumber,
            dealer: SEATS[state.dealer].next,
            usMatchScore: state.usMatchScore,
            themMatchScore: state.themMatchScore,
          });
        }, state.settings.fastMode ? 750 : 1200);
      } else if (state.currentContract && state.consecutivePasses >= 3) {
        beginPlayPhase();
      } else {
        const nextSeat = SEATS[seatId].next;
        state.currentTurn = nextSeat;
        state.statusHint = SEATS[nextSeat].isHuman
          ? "À vous d'enchérir"
          : `${SEATS[nextSeat].displayName} réfléchit…`;
        render();
        scheduleNextBotActionIfNeeded();
      }
    }
  }

  function syncSelectedBidValue() {
    const minNext = BeloteRules.minimumNextBid(state.currentContract);
    if (minNext === null) return;
    const available = [...STANDARD_BID_VALUES.filter((v) => v >= minNext), CAPOT_VALUE];
    if (!available.includes(state.selectedBidValue)) {
      state.selectedBidValue = available[0];
    }
  }

  function beginPlayPhase() {
    const contract = state.currentContract;
    if (!contract) return;
    const sorted = {};
    for (const seatId of Object.keys(state.hands)) {
      sorted[seatId] = BeloteRules.sortHand(state.hands[seatId], contract.type);
    }
    state.hands = sorted;
    state.phase = Phase.PLAYING;
    state.latestSpeech = {};
    state.beloteHolder = BeloteRules.findBeloteHolder(sorted, contract.type);
    state.beloteProgress = 0;
    const firstLead = SEATS[state.dealer].next;
    state.currentTurn = firstLead;
    state.statusHint = SEATS[firstLead].isHuman
      ? "À vous d'entamer"
      : `${SEATS[firstLead].displayName} entame…`;
    showBanner(`Contrat : ${formatContract(contract)} (${SEATS[contract.bidder].displayName})`);
    render();
    scheduleNextBotActionIfNeeded();
  }

  function playHumanCard(card) {
    if (state.phase !== Phase.PLAYING || state.currentTurn !== "SUD") return;
    const contract = state.currentContract;
    if (!contract) return;
    const legal = BeloteRules.getLegalCards(state.hands.SUD, "SUD", state.currentTrick, contract.type);
    if (!legal.some((c) => c.id === card.id)) return;
    applyCardPlay("SUD", card);
  }

  function applyCardPlay(seatId, card) {
    const contract = state.currentContract;
    if (!contract) return;
    const hand = state.hands[seatId] || [];
    if (!hand.some((c) => c.id === card.id)) return;

    state.hands[seatId] = hand.filter((c) => c.id !== card.id);
    state.currentTrick.push({ seat: seatId, card });

    if (seatId === state.beloteHolder && BeloteRules.isBeloteCard(card, contract.type)) {
      state.beloteProgress += 1;
      const call = state.beloteProgress === 1 ? "Belote !" : "Rebelote ! (+20)";
      state.latestSpeech[seatId] = call;
      showBanner(`${SEATS[seatId].displayName} annonce ${call}`);
    }

    if (state.currentTrick.length < 4) {
      const nextSeat = SEATS[seatId].next;
      state.currentTurn = nextSeat;
      state.statusHint = SEATS[nextSeat].isHuman
        ? "À vous de jouer"
        : `${SEATS[nextSeat].displayName} joue…`;
      render();
      scheduleNextBotActionIfNeeded();
    } else {
      const isLastTrick = state.completedTricks.length === 7;
      const winner = BeloteRules.determineTrickWinner(state.currentTrick, contract.type);
      const trickPts = BeloteRules.trickPoints(state.currentTrick, contract.type, isLastTrick);

      state.phase = Phase.TRICK_PAUSE;
      state.trickWinnerHighlight = winner;
      state.statusHint = `${SEATS[winner].displayName} remporte le pli (+${trickPts} pts)`;
      render();

      clearTurnTimer();
      const snapshotPlays = [...state.currentTrick];
      turnTimer = setTimeout(() => {
        resolveCompletedTrick(snapshotPlays, winner, trickPts);
      }, state.settings.fastMode ? 750 : 1250);
    }
  }

  function resolveCompletedTrick(plays, winner, trickPts) {
    const contract = state.currentContract;
    if (!contract) return;
    const completed = {
      trickNumber: state.completedTricks.length + 1,
      plays,
      winner,
      points: trickPts,
    };
    state.completedTricks.push(completed);
    state.lastTrick = completed;
    state.currentTrick = [];
    state.trickWinnerHighlight = null;
    state.latestSpeech = {};

    if (SEATS[winner].team === "NOUS") {
      state.usRoundPoints += trickPts;
      state.usTricksWon += 1;
    } else {
      state.themRoundPoints += trickPts;
      state.themTricksWon += 1;
    }

    if (state.completedTricks.length === 8) {
      const beloteTeam = state.beloteProgress >= 2 && state.beloteHolder ? SEATS[state.beloteHolder].team : null;
      const summary = BeloteRules.scoreRound({
        roundNumber: state.roundNumber,
        contract,
        usCardPoints: state.usRoundPoints,
        themCardPoints: state.themRoundPoints,
        usTricks: state.usTricksWon,
        themTricks: state.themTricksWon,
        beloteTeam,
        currentUsMatchScore: state.usMatchScore,
        currentThemMatchScore: state.themMatchScore,
      });
      const target = state.settings.targetScore;
      const matchFinished =
        (summary.totalUsScore >= target || summary.totalThemScore >= target) &&
        summary.totalUsScore !== summary.totalThemScore;

      state.usMatchScore = summary.totalUsScore;
      state.themMatchScore = summary.totalThemScore;
      state.roundSummary = summary;
      state.phase = matchFinished ? Phase.MATCH_OVER : Phase.ROUND_OVER;
      state.statusHint = summary.contractSucceeded ? "Contrat réussi !" : "Contrat chuté !";
      render();
      openSummaryDialog();
    } else {
      state.phase = Phase.PLAYING;
      state.currentTurn = winner;
      state.statusHint = SEATS[winner].isHuman
        ? "À vous de jouer"
        : `${SEATS[winner].displayName} entame…`;
      render();
      scheduleNextBotActionIfNeeded();
    }
  }

  function scheduleNextBotActionIfNeeded() {
    if (SEATS[state.currentTurn].isHuman) return;
    if (state.phase !== Phase.BIDDING && state.phase !== Phase.PLAYING) return;

    clearTurnTimer();
    const delayMs = state.settings.fastMode ? 420 : 820;
    turnTimer = setTimeout(() => {
      if (SEATS[state.currentTurn].isHuman) return;
      if (state.phase === Phase.BIDDING) {
        const seatId = state.currentTurn;
        const decision = BeloteBotAi.chooseBid(
          seatId,
          state.hands[seatId] || [],
          state.currentContract,
          state.settings.allowTaSa
        );
        applyBidAction(seatId, decision);
      } else if (state.phase === Phase.PLAYING) {
        const seatId = state.currentTurn;
        const card = BeloteBotAi.chooseCard(
          seatId,
          state.hands[seatId] || [],
          state.currentTrick,
          state.currentContract,
          state.completedTricks
        );
        applyCardPlay(seatId, card);
      }
    }, delayMs);
  }

  // --- DOM Rendering --------------------------------------------------------
  const el = {
    homeScreen: document.getElementById("homeScreen"),
    tableScreen: document.getElementById("tableScreen"),
    resumeMatchBtn: document.getElementById("resumeMatchBtn"),
    resumeScoreText: document.getElementById("resumeScoreText"),
    startNewGameBtn: document.getElementById("startNewGameBtn"),
    targetScoreGroup: document.getElementById("targetScoreGroup"),
    toggleTaSa: document.getElementById("toggleTaSa"),
    toggleFastMode: document.getElementById("toggleFastMode"),
    openRulesBtn: document.getElementById("openRulesBtn"),
    backHomeBtn: document.getElementById("backHomeBtn"),
    usMatchScore: document.getElementById("usMatchScore"),
    themMatchScore: document.getElementById("themMatchScore"),
    hudContractBadge: document.getElementById("hudContractBadge"),
    lastTrickBtn: document.getElementById("lastTrickBtn"),
    tableAiCoachBtn: document.getElementById("tableAiCoachBtn"),
    seatNord: document.getElementById("seatNord"),
    seatOuest: document.getElementById("seatOuest"),
    seatEst: document.getElementById("seatEst"),
    centerFelt: document.getElementById("centerFelt"),
    bannerToast: document.getElementById("bannerToast"),
    statusHintChip: document.getElementById("statusHintChip"),
    roundProgressChip: document.getElementById("roundProgressChip"),
    playerHandFan: document.getElementById("playerHandFan"),
    biddingPanel: document.getElementById("biddingPanel"),
    biddingPanelTitle: document.getElementById("biddingPanelTitle"),
    biddingAiCoachBtn: document.getElementById("biddingAiCoachBtn"),
    bidValuesRow: document.getElementById("bidValuesRow"),
    bidSuitsRow: document.getElementById("bidSuitsRow"),
    bidActionsRow: document.getElementById("bidActionsRow"),
    rulesDialog: document.getElementById("rulesDialog"),
    lastTrickDialog: document.getElementById("lastTrickDialog"),
    lastTrickMeta: document.getElementById("lastTrickMeta"),
    lastTrickCards: document.getElementById("lastTrickCards"),
    summaryDialog: document.getElementById("summaryDialog"),
    summaryKicker: document.getElementById("summaryKicker"),
    summaryHeadline: document.getElementById("summaryHeadline"),
    summaryContractBidder: document.getElementById("summaryContractBidder"),
    summaryContractDesc: document.getElementById("summaryContractDesc"),
    summaryScoreTable: document.getElementById("summaryScoreTable"),
    summaryHomeBtn: document.getElementById("summaryHomeBtn"),
    summaryContinueBtn: document.getElementById("summaryContinueBtn"),
    aiCoachDialog: document.getElementById("aiCoachDialog"),
    aiCoachContent: document.getElementById("aiCoachContent"),
  };

  function closeAllDialogs() {
    [el.rulesDialog, el.lastTrickDialog, el.summaryDialog, el.aiCoachDialog].forEach((d) => {
      if (d.open) d.close();
    });
  }

  function createCardElement(card, { isTrump = false, isPlayable = true, isWinner = false, small = false, onClick = null } = {}) {
    const div = document.createElement("div");
    const classes = ["playing-card", card.suit.isRed ? "red" : "black"];
    if (small) classes.push("sm");
    if (isTrump) classes.push("trump");
    if (isWinner) classes.push("winner");
    if (!isPlayable) classes.push("disabled");
    if (onClick && isPlayable) classes.push("clickable");
    div.className = classes.join(" ");
    div.title = card.frenchLabel;

    const courtLabels = { VALET: "VALET", DAME: "DAME", ROI: "ROI", AS: "AS" };
    const court = courtLabels[card.rank.id] || "";

    div.innerHTML = `
      <div class="card-corner">
        <span class="card-rank">${card.rank.label}</span>
        <span class="card-suit">${card.suit.symbol}</span>
      </div>
      ${isTrump ? `<span class="card-trump-star">★</span>` : ""}
      <div class="card-center">
        <span class="card-center-pip">${card.suit.symbol}</span>
        ${court ? `<span class="card-center-court">${court}</span>` : ""}
      </div>
      <div class="card-corner-bottom">${card.rank.label}</div>
    `;

    if (onClick && isPlayable) {
      div.addEventListener("click", onClick);
    }
    return div;
  }

  function renderSeatBadge(container, seatId, horizontalCards) {
    const seat = SEATS[seatId];
    const cardsRemaining = (state.hands[seatId] || []).length;
    const isActive =
      state.currentTurn === seatId &&
      (state.phase === Phase.BIDDING || state.phase === Phase.PLAYING);
    const isDealer = state.dealer === seatId;
    const speech = state.latestSpeech[seatId];
    const isPartner = seatId === "NORD";

    const pillCls = ["seat-pill"];
    if (isActive) pillCls.push("active");
    if (isPartner) pillCls.push("partner");

    const visibleBacks = Math.min(cardsRemaining, horizontalCards ? 6 : 3);
    let backsHtml = "";
    if (cardsRemaining > 0) {
      backsHtml = `<div class="mini-backs">`;
      for (let i = 0; i < visibleBacks; i++) {
        backsHtml += `<div class="mini-back"><img src="assets/card_back.jpg" alt="" /></div>`;
      }
      if (!horizontalCards) {
        backsHtml += `<span class="cards-left-num">${cardsRemaining}</span>`;
      }
      backsHtml += `</div>`;
    }

    const speechHtml = speech
      ? `<div class="speech-bubble ${speech.toLowerCase().includes("contré") ? "contre" : ""}">${speech}</div>`
      : "";

    container.innerHTML = `
      <div class="${pillCls.join(" ")}">
        <span class="seat-dot"></span>
        <span>${seat.displayName}</span>
        ${isDealer ? `<span class="dealer-tag">D</span>` : ""}
      </div>
      ${backsHtml}
      ${speechHtml}
    `;
  }

  function renderBiddingPanel() {
    const show = state.phase === Phase.BIDDING && state.currentTurn === "SUD";
    el.biddingPanel.classList.toggle("hidden", !show);
    if (!show) return;

    const isSurcontre = state.surcontreResponsesRemaining > 0;
    el.biddingPanelTitle.textContent = isSurcontre
      ? "⚖ Contrat contré ! Votre réponse"
      : "⚖ Enchères — À vous de parler";

    const minNext = BeloteRules.minimumNextBid(state.currentContract);
    const availableValues = minNext === null ? [] : [...STANDARD_BID_VALUES.filter((v) => v >= minNext), CAPOT_VALUE];
    if (availableValues.length && !availableValues.includes(state.selectedBidValue)) {
      state.selectedBidValue = availableValues[0];
    }

    const canRaise = !isSurcontre && BeloteRules.canRaiseBid(state.currentContract) && availableValues.length > 0;
    const canContre = !isSurcontre && BeloteRules.canContre("SUD", state.currentContract);
    const canSurcontre = isSurcontre && BeloteRules.canSurcontre("SUD", state.currentContract);

    el.bidValuesRow.classList.toggle("hidden", !canRaise);
    el.bidSuitsRow.classList.toggle("hidden", !canRaise);

    if (canRaise) {
      el.bidValuesRow.innerHTML = "";
      for (const val of availableValues) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `bid-chip ${state.selectedBidValue === val ? "selected" : ""}`;
        btn.textContent = val === CAPOT_VALUE ? "Capot" : String(val);
        btn.addEventListener("click", () => {
          state.selectedBidValue = val;
          renderBiddingPanel();
        });
        el.bidValuesRow.appendChild(btn);
      }

      const types = SUITS.map((s) => ({ kind: "SUIT", suitId: s.id }));
      if (state.settings.allowTaSa) types.push({ kind: "TA" }, { kind: "SA" });

      el.bidSuitsRow.innerHTML = "";
      for (const t of types) {
        const meta = contractTypeMeta(t);
        const isRed = t.kind === "SUIT" && SUIT_BY_ID[t.suitId].isRed;
        const selected = contractTypesEqual(state.selectedBidType, t);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `suit-chip ${t.kind !== "SUIT" ? "text-sm" : ""} ${isRed ? "red" : ""} ${selected ? "selected" : ""}`;
        btn.textContent = meta.shortLabel;
        btn.addEventListener("click", () => {
          state.selectedBidType = t;
          renderBiddingPanel();
        });
        el.bidSuitsRow.appendChild(btn);
      }
    }

    el.bidActionsRow.innerHTML = "";
    const passBtn = document.createElement("button");
    passBtn.type = "button";
    passBtn.className = "btn btn-outline";
    passBtn.textContent = "Passer";
    passBtn.addEventListener("click", () => applyBidAction("SUD", { kind: "PASS" }));
    el.bidActionsRow.appendChild(passBtn);

    if (canRaise) {
      const isCapot = state.selectedBidValue === CAPOT_VALUE;
      const meta = contractTypeMeta(state.selectedBidType);
      const bidBtn = document.createElement("button");
      bidBtn.type = "button";
      bidBtn.className = "btn btn-gold";
      bidBtn.textContent = isCapot ? `Capot ${meta.shortLabel}` : `${state.selectedBidValue} ${meta.shortLabel}`;
      bidBtn.addEventListener("click", () =>
        applyBidAction("SUD", {
          kind: "BID",
          points: state.selectedBidValue,
          type: state.selectedBidType,
          isCapot,
        })
      );
      el.bidActionsRow.appendChild(bidBtn);
    }

    if (canContre) {
      const cBtn = document.createElement("button");
      cBtn.type = "button";
      cBtn.className = "btn btn-crimson";
      cBtn.textContent = "Contrer ×2";
      cBtn.addEventListener("click", () => applyBidAction("SUD", { kind: "CONTRE" }));
      el.bidActionsRow.appendChild(cBtn);
    }

    if (canSurcontre) {
      const sBtn = document.createElement("button");
      sBtn.type = "button";
      sBtn.className = "btn btn-crimson";
      sBtn.textContent = "Surcontrer ×4";
      sBtn.addEventListener("click", () => applyBidAction("SUD", { kind: "SURCONTRE" }));
      el.bidActionsRow.appendChild(sBtn);
    }
  }

  function render() {
    const isHome = state.phase === Phase.HOME;
    el.homeScreen.classList.toggle("hidden", !isHome);
    el.tableScreen.classList.toggle("hidden", isHome);

    if (isHome) {
      const active = hasActiveMatch();
      el.resumeMatchBtn.classList.toggle("hidden", !active);
      el.resumeScoreText.textContent = `${state.usMatchScore} – ${state.themMatchScore}`;
      el.startNewGameBtn.className = active ? "btn btn-outline" : "btn btn-gold";

      el.targetScoreGroup.querySelectorAll(".score-chip").forEach((chip) => {
        chip.classList.toggle("active", Number(chip.dataset.score) === state.settings.targetScore);
      });
      el.toggleTaSa.checked = state.settings.allowTaSa;
      el.toggleFastMode.checked = state.settings.fastMode;
      return;
    }

    // Table HUD
    el.usMatchScore.textContent = String(state.usMatchScore);
    el.themMatchScore.textContent = String(state.themMatchScore);
    const c = state.currentContract;
    el.hudContractBadge.classList.toggle("doubled", !!c && c.multiplier > 1);
    if (c) {
      const meta = contractTypeMeta(c.type);
      const val = c.isCapot ? "Capot" : String(c.points);
      const suffix = c.multiplier === 2 ? " ×2" : c.multiplier === 4 ? " ×4" : "";
      el.hudContractBadge.textContent = `${val} ${meta.shortLabel}${suffix}`;
    } else {
      el.hudContractBadge.textContent = `Donne #${state.roundNumber}`;
    }

    // Seats
    renderSeatBadge(el.seatNord, "NORD", true);
    renderSeatBadge(el.seatOuest, "OUEST", false);
    renderSeatBadge(el.seatEst, "EST", false);

    // Center Felt
    el.centerFelt.innerHTML = "";
    const trumpSuitId = c ? contractTypeMeta(c.type).trumpSuitId : null;
    if (state.phase === Phase.BIDDING) {
      const med = document.createElement("div");
      med.className = "auction-medallion";
      if (!c) {
        med.innerHTML = `<div class="kicker">ENCHÈRES</div><div class="empty">Aucun contrat</div>`;
      } else {
        const meta = contractTypeMeta(c.type);
        const val = c.isCapot ? "Capot" : String(c.points);
        const multText = c.multiplier === 2 ? " • CONTRÉ ×2" : c.multiplier === 4 ? " • SURCONTRÉ ×4" : "";
        med.innerHTML = `
          <div class="kicker">ENCHÈRES</div>
          <div class="value">${val} ${meta.shortLabel}</div>
          <div class="sub ${c.multiplier > 1 ? "doubled" : ""}">par ${SEATS[c.bidder].displayName}${multText}</div>
        `;
      }
      el.centerFelt.appendChild(med);
    } else {
      const circle = document.createElement("div");
      const isRedContract = c && c.type.kind === "SUIT" && SUIT_BY_ID[c.type.suitId].isRed;
      circle.className = `felt-circle ${isRedContract ? "red" : ""}`;
      circle.textContent = !state.currentTrick.length ? (c ? contractTypeMeta(c.type).shortLabel : "♠") : "";
      el.centerFelt.appendChild(circle);

      for (const play of state.currentTrick) {
        const slot = document.createElement("div");
        slot.className = `trick-slot ${play.seat}`;
        const isWin = state.trickWinnerHighlight === play.seat;
        const cardEl = createCardElement(play.card, {
          isTrump: trumpSuitId && play.card.suit.id === trumpSuitId,
          isPlayable: true,
          isWinner: isWin,
          small: true,
        });
        slot.appendChild(cardEl);
        el.centerFelt.appendChild(slot);
      }
    }

    // Banner
    el.bannerToast.classList.toggle("hidden", !state.bannerMessage);
    if (state.bannerMessage) el.bannerToast.textContent = state.bannerMessage;

    // Status strip
    el.statusHintChip.textContent = state.statusHint;
    el.statusHintChip.classList.toggle("my-turn", state.currentTurn === "SUD");
    const showRoundProg = state.phase === Phase.PLAYING || state.phase === Phase.TRICK_PAUSE;
    el.roundProgressChip.classList.toggle("hidden", !showRoundProg);
    el.roundProgressChip.textContent = `Plis ${state.usTricksWon}-${state.themTricksWon} • Pts ${state.usRoundPoints}-${state.themRoundPoints}`;

    // Player Hand
    const myHand = state.hands.SUD || [];
    const canPlayNow = state.phase === Phase.PLAYING && state.currentTurn === "SUD";
    const legalIds = new Set(
      canPlayNow && c
        ? BeloteRules.getLegalCards(myHand, "SUD", state.currentTrick, c.type).map((card) => card.id)
        : myHand.map((card) => card.id)
    );
    el.playerHandFan.innerHTML = "";
    myHand.forEach((card, idx) => {
      const isLegal = legalIds.has(card.id);
      const cardEl = createCardElement(card, {
        isTrump: trumpSuitId && card.suit.id === trumpSuitId,
        isPlayable: canPlayNow ? isLegal : true,
        onClick: canPlayNow && isLegal ? () => playHumanCard(card) : null,
      });
      cardEl.style.zIndex = String(idx + 1);
      el.playerHandFan.appendChild(cardEl);
    });

    renderBiddingPanel();
  }

  // --- Dialogs --------------------------------------------------------------
  function openLastTrickDialog() {
    el.lastTrickCards.innerHTML = "";
    if (!state.lastTrick) {
      el.lastTrickMeta.textContent = "Aucun pli joué pour le moment.";
    } else {
      const t = state.lastTrick;
      el.lastTrickMeta.textContent = `Pli #${t.trickNumber} • Gagné par ${SEATS[t.winner].displayName} (+${t.points} pts)`;
      const trumpSuitId = state.currentContract ? contractTypeMeta(state.currentContract.type).trumpSuitId : null;
      for (const play of t.plays) {
        const wrap = document.createElement("div");
        wrap.className = `last-trick-item ${play.seat === t.winner ? "winner" : ""}`;
        const label = document.createElement("span");
        label.textContent = SEATS[play.seat].displayName;
        wrap.appendChild(label);
        wrap.appendChild(
          createCardElement(play.card, {
            isTrump: trumpSuitId && play.card.suit.id === trumpSuitId,
            isWinner: play.seat === t.winner,
            small: true,
          })
        );
        el.lastTrickCards.appendChild(wrap);
      }
    }
    el.lastTrickDialog.showModal();
  }

  function openSummaryDialog() {
    const s = state.roundSummary;
    if (!s) return;
    const isMatchOver = state.phase === Phase.MATCH_OVER;
    const weWon = s.totalUsScore >= s.totalThemScore;

    el.summaryKicker.textContent = `DONNE #${s.roundNumber}`;
    if (isMatchOver) {
      el.summaryHeadline.textContent = weWon ? "🏆 Victoire de votre équipe !" : "Défaite — Revanche ?";
      el.summaryHeadline.style.color = weWon ? "var(--brass-bright)" : "var(--crimson-accent)";
    } else if (s.isCapotAchieved && s.contractSucceeded) {
      el.summaryHeadline.textContent = "Capot Réalisé !";
      el.summaryHeadline.style.color = SEATS[s.contract.bidder].team === "NOUS" ? "var(--success)" : "var(--crimson-accent)";
    } else {
      el.summaryHeadline.textContent = s.contractSucceeded ? "Contrat Réussi !" : "Contrat Chuté !";
      const goodForUs = (s.contractSucceeded && SEATS[s.contract.bidder].team === "NOUS") || (!s.contractSucceeded && SEATS[s.contract.bidder].team === "EUX");
      el.summaryHeadline.style.color = goodForUs ? "var(--success)" : "var(--crimson-accent)";
    }

    el.summaryContractBidder.textContent = `Contrat (${SEATS[s.contract.bidder].displayName})`;
    el.summaryContractDesc.textContent = formatContract(s.contract);

    let rowsHtml = `
      <div class="score-row head"><span>Équipe</span><span class="mono">NOUS</span><span class="mono">EUX</span></div>
      <div class="score-row"><span>Points plis (${s.usTricks}/${s.themTricks})</span><span class="mono">${s.usCardPoints}</span><span class="mono">${s.themCardPoints}</span></div>
    `;
    if (s.beloteTeam) {
      rowsHtml += `<div class="score-row"><span>Belote-Rebelote</span><span class="mono">${s.beloteTeam === "NOUS" ? "+20" : "—"}</span><span class="mono">${s.beloteTeam === "EUX" ? "+20" : "—"}</span></div>`;
    }
    rowsHtml += `
      <div class="score-row highlight"><span>Points gagnés</span><span class="mono">+${s.usScoreAdded}</span><span class="mono">+${s.themScoreAdded}</span></div>
      <div class="score-row total"><span>Total (obj. ${state.settings.targetScore})</span><span class="mono">${s.totalUsScore}</span><span class="mono">${s.totalThemScore}</span></div>
    `;
    el.summaryScoreTable.innerHTML = rowsHtml;

    el.summaryHomeBtn.classList.toggle("hidden", !isMatchOver);
    el.summaryContinueBtn.textContent = isMatchOver ? "Nouvelle partie" : "Donne suivante";
    if (!el.summaryDialog.open) el.summaryDialog.showModal();
  }

  function openAiCoachDialog() {
    const raw = buildCoachAdvice(state);
    const formatted = raw
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    el.aiCoachContent.innerHTML = formatted;
    if (!el.aiCoachDialog.open) el.aiCoachDialog.showModal();
  }

  // --- Event Listeners ------------------------------------------------------
  el.startNewGameBtn.addEventListener("click", startNewMatch);
  el.resumeMatchBtn.addEventListener("click", resumeGame);

  el.targetScoreGroup.querySelectorAll(".score-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      state.settings.targetScore = Number(chip.dataset.score);
      saveSettings(state.settings);
      render();
    });
  });

  el.toggleTaSa.addEventListener("change", () => {
    state.settings.allowTaSa = el.toggleTaSa.checked;
    saveSettings(state.settings);
  });

  el.toggleFastMode.addEventListener("change", () => {
    state.settings.fastMode = el.toggleFastMode.checked;
    saveSettings(state.settings);
  });

  el.openRulesBtn.addEventListener("click", () => el.rulesDialog.showModal());
  document.getElementById("closeRulesBtn").addEventListener("click", () => el.rulesDialog.close());
  document.getElementById("closeRulesTopBtn").addEventListener("click", () => el.rulesDialog.close());

  el.backHomeBtn.addEventListener("click", goHome);
  el.lastTrickBtn.addEventListener("click", openLastTrickDialog);
  document.getElementById("closeLastTrickBtn").addEventListener("click", () => el.lastTrickDialog.close());
  document.getElementById("closeLastTrickTopBtn").addEventListener("click", () => el.lastTrickDialog.close());

  el.tableAiCoachBtn.addEventListener("click", openAiCoachDialog);
  el.biddingAiCoachBtn.addEventListener("click", openAiCoachDialog);
  document.getElementById("summaryAiBtn").addEventListener("click", openAiCoachDialog);
  document.getElementById("refreshAiCoachBtn").addEventListener("click", openAiCoachDialog);
  document.getElementById("closeAiCoachBtn").addEventListener("click", () => el.aiCoachDialog.close());
  document.getElementById("closeAiCoachTopBtn").addEventListener("click", () => el.aiCoachDialog.close());

  el.summaryHomeBtn.addEventListener("click", goHome);
  el.summaryContinueBtn.addEventListener("click", () => {
    if (state.phase === Phase.MATCH_OVER) startNewMatch();
    else startNextRound();
  });

  // Empêcher la fermeture du bilan avec Échap sans action
  el.summaryDialog.addEventListener("cancel", (e) => e.preventDefault());

  render();

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }
})();
