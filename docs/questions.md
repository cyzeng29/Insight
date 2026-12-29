# What makes a good question

One question a day is the reason to open the journal. It has to read as if a friend remembers what you wrote.

## The rules

1. **One thought.** One short statement, then one question. At most about 20 words.
2. **Something they wrote,** named with a detail, and with the day if that helps.
3. **True without reading between the lines.** No guessed feeling, motive, habit, problem or cause.
4. **Open, and small enough for tonight.** Not yes or no. A few sentences answer it.
5. **Words a friend would say.** No therapy words, no advice in disguise, no praise, nothing clever.
6. **It leads somewhere new:** a change between two pages, two pages that pull in different directions, something mentioned in passing, something said once that never came back, a person, what was in a good day, a decision that is put off.
7. **Quiet on hard days.** Never cheerful, never digging. Danger brings the support card and no question.
8. **Not the same subject or kind on following days.**

## Bad and good

| Bad | Why | Good |
| --- | --- | --- |
| Your runs keep showing up next to your clearest days. What usually talks you out of the first ten minutes? | Two thoughts, and nobody wrote that something talks them out of it | “Knowing it is not the hard part,” you wrote about running to sleep better. What is the hard part? |
| You said no to one extra shift and felt tall. Where else is a yes waiting to be looked at twice? | A riddle, and advice | You said yes to the slides twice without checking your week, and no to an extra shift. What was different? |
| All that worry, and it went fine. What are you worrying about now that might go the same way? | Assumes a worry, and comforts | “I should remember that sentence,” you wrote when the midterm went fine. When could you have used it since? |
| What are you afraid would happen if you looked at your week first? | Guesses a fear | You said yes to the slides again before checking your calendar. What would you have said after checking? |
| You notice what sleep changes. What would the day before a good night look like? | Vague, about nothing they wrote | You were awake at one on November 8 and again on December 17. What comes up then that the day leaves out? |

## Where the rules live

| What | Where |
| --- | --- |
| What code can check (`faultsOf`), and questions made without AI (`plainQuestion`) | `app/src/core/ask.ts` |
| The prompt. The AI offers three questions with the words each rests on. The first without a fault is taken, or else a plain one | `server/src/question.ts` |
| The questions of the lab, each tied to its pages | `app/src/lab/prepared.ts`, and those already asked in `app/src/lab/sample.ts` |
| The question after a ticket | `app/src/core/afterTicket.ts` |
| Tests with made-up journals, and the test with the real AI | `tests/ask.test.ts`, `server/ai-test/` |

Code cannot tell whether a question is worth answering, or whether a statement twists what was meant. Read some of the real ones now and then.

## Sixty plain questions, judged

Made without AI from the made-up weeks and five small journals: very short, sad, light, about work, and odd. A plain question is what people get when the AI breaks the rules, so it must never be wrong, and may be a little dull.

Changed after the first rounds: “What brought it to mind?” and “What did you think when you heard it?” did not fit half of their sentences. “What made it that way?” was asked about a quiet room. “What was the rest of that day like?” was asked two months later. “You said no to something today” said nothing and named a day that moves. Every question began with a date. The same sentence came back after three days. “Dr.” ended a sentence.

Result: 16 good, 30 fair, 14 weak, none untrue. The weak ones come from pages that say almost nothing.

| | Question, and its pages | | |
| --- | --- | --- | --- |
| 1 | You wrote about Grandma on December 2 and December 28. What have you not written about Grandma yet? (12-02, 12-28) | good | A person, two days, and room for something new. |
| 2 | On December 28 you wrote: “Before I fill it, I want to put in the runs…” What made you think of it? (12-28) | fair | The cut takes the point away, but what is left is true. |
| 3 | On November 2 you wrote: “We laughed until the waiter came over.” What do you remember best about it? (11-02) | good | Brings the evening back. |
| 4 | “Ran along the river before class,” you wrote on October 26. What would you add to it now? (10-26) | fair | Nothing new to say about a run from October. |
| 5 | On October 31 you wrote: “Slept nine hours and woke up a person.” What else do you remember from that day? (10-31) | fair |  |
| 6 | On November 25 you wrote: “Thinking about whether I want to stay on this track.” Where do you stand on it now? (11-25) | good | An open decision. |
| 7 | On December 28 you wrote: “Looking at next semester.” What would you add to it now? (12-28) | fair |  |
| 8 | On October 21 you wrote: “First week of the new schedule.” What else do you remember from that day? (10-21) | fair |  |
| 9 | “Slow, but I ran,” you wrote on November 4. What would you add to it now? (11-04) | fair |  |
| 10 | On November 22 you wrote: “Washed everything, opened the windows, read by the light.” What else do you remember from that day? (11-22) | fair |  |
| 11 | You wrote about Grandma on December 2 and December 28. What have you not written about Grandma yet? (12-02, 12-28) | weak | The same as 1, three days later: nothing new was written, and the list of earlier questions holds five. |
| 12 | On November 2 you wrote: “I have missed them, and it was only a train ride.” What would you add to it now? (11-02) | fair |  |
| 13 | On November 20 you wrote: “Walked to the market with Maya.” What else do you remember from that day? (11-20) | fair |  |
| 14 | “Slept seven and a half hours, the most in weeks,” you wrote on December 12. What else do you remember from that day? (12-12) | fair |  |
| 15 | “We did not talk about school once,” you wrote on November 20. What would you add to it now? (11-20) | fair |  |
| 16 | On December 28 you wrote: “Before I fill it, I want to put in the runs…” What made you think of it? (12-28) | weak | As 11. |
| 17 | On November 6 you asked yourself: “Why did I agree to lead the next one?” What would you answer now? (11-06) | good | Their own question, never answered. |
| 18 | On November 29 you wrote: “Midterm in my head like a song.” What else do you remember from that day? (11-29) | fair |  |
| 19 | “I was so worried there, about things I cannot even name now,” you wrote on December 26. What would you add to it now? (12-26) | fair |  |
| 20 | On December 26 you wrote: “Ran past my old school.” What was the rest of that day like? (12-26) | fair |  |
| 21 | On December 5 you said yes to the slides before checking your own calendar. What made you say yes? (12-05) | good | Their own words, no quote marks needed. |
| 22 | On December 29 you wrote: “ok” What else do you remember from that day? (12-29) | weak | “ok” gives nothing. The question does not pretend it does. |
| 23 | On January 1 you wrote: “Work. Gym. Bed.” What else do you remember from that day? (01-01) | weak |  |
| 24 | On January 4 you wrote: “tired” What else do you remember from that day? (01-04) | weak | The same. Better than guessing why. |
| 25 | On January 7 you wrote: “nothing today” What was the rest of that day like? (01-07) | weak |  |
| 26 | On January 10 you wrote: “Rain” What was the rest of that day like? (01-10) | weak |  |
| 27 | “Pizza with Lena,” you wrote on January 13. What would you add to it now? (01-13) | fair |  |
| 28 | On January 16 you wrote: “meh” What else do you remember from that day? (01-16) | weak | The same. |
| 29 | “Glad it is over,” you wrote on January 19. What was the rest of that day like? (01-19) | fair |  |
| 30 | On January 22 you wrote: “Lena called. Good news!!” What was the rest of that day like? (01-22) | weak | Asks past the good news. A machine cannot tell what the news was. |
| 31 | On December 29 you wrote: “Mom went back into the hospital.” What would you like to add, if anything? (12-29) | fair | Does not ask about the hospital, only leaves room. |
| 32 | On January 1 you wrote: “I cried in the car again.” What else would you like to say about that? (01-01) | fair | Quiet, no digging. |
| 33 | “Dad’s chair is still by the window,” you wrote on January 4. How is that now? (01-04) | good | Lasts, so “now” fits. |
| 34 | “Everything is heavy,” you wrote on January 7. How is that now? (01-07) | good |  |
| 35 | “I ate toast for dinner,” you wrote on January 10. What else would you like to say about that? (01-10) | fair | The word for a lonely evening was not quoted. Good. |
| 36 | On January 13 you wrote: “Walked to the lake.” What would you like to add, if anything? (01-13) | fair | Not cheerful after a hard week. |
| 37 | “I miss her laugh most in the mornings,” you wrote on January 16. How is that now? (01-16) | good |  |
| 38 | “Two windows and a tiny balcony,” you wrote on December 29. What else do you remember from that day? (12-29) | fair |  |
| 39 | “Noah laughed for the first time at the cat,” you wrote on January 1. What do you remember best about it? (01-01) | fair | Fine for a light day. |
| 40 | “Best evening in weeks,” you wrote on January 4. What made it good? (01-04) | good | Short and answerable. |
| 41 | On January 7 you wrote: “I want to learn how to bake bread before winter.” What made you think of it? (01-07) | fair |  |
| 42 | On January 10 you wrote: “We ate the brick.” What was the rest of that day like? (01-10) | fair | The joke is lost. |
| 43 | “Dinner with Tom and his sister on the balcony,” you wrote on January 13. What else do you remember from that day? (01-13) | fair |  |
| 44 | On January 16 you asked yourself: “Maybe I should ask for the four-day week?” Where do you stand on it now? (01-16) | good | Theirs, and open. |
| 45 | On January 19 you wrote: “The bread failed and the train failed.” What else would you like to say about that? (01-19) | fair |  |
| 46 | On January 22 you wrote: “I’d love to see my brother more often.” What made you think of it? (01-22) | fair |  |
| 47 | “I don’t know whether I want to lead it,” you wrote on December 29. Where do you stand on it now? (12-29) | good | An open decision. |
| 48 | “The launch deck: 43 slides,” you wrote on January 1. What would you add to it now? (01-01) | fair |  |
| 49 | On January 4 you agreed to take the on-call shift. What made you agree? (01-04) | good | Says what was said, asks for the reason. |
| 50 | On January 7 you asked yourself: “Should I tell Priya that I am looking around?” What would you answer now? (01-07) | good | Their own question. |
| 51 | “Nice people, ugly office,” you wrote on January 10. What else do you remember from that day? (01-10) | fair |  |
| 52 | On January 13 you said no to the launch lead. What made you say no? (01-13) | good |  |
| 53 | On January 13 you wrote: “Priya said she was surprised.” What stayed with you from that? (01-13) | good | As 49. |
| 54 | On January 19 you wrote: “I will call the recruiter on Monday.” What do you hope comes of it? (01-19) | good | Looks ahead without advice. |
| 55 | On December 29 you wrote: “today I went to the shop…” What was the rest of that day like? (12-29) | weak | The boat would have been better. The cut stops before it. |
| 56 | “He is right about the dishes,” you wrote on January 1. What would you add to it now? (01-01) | fair |  |
| 57 | On January 4 you wrote: “WHY IS THE PRINTER LIKE THIS.” What else do you remember from that day? (01-04) | weak | Harmless. |
| 58 | “Mr. Ortiz next door disagrees,” you wrote on January 7. What was the rest of that day like? (01-07) | weak | About the wrong half of the page. |
| 59 | On January 10 you wrote: “I love Mondays off.” What would you add to it now? (01-10) | weak |  |
| 60 | On January 13 you wrote: “The knee is better.” What else do you remember from that day? (01-13) | weak | Little to hold on to. |
