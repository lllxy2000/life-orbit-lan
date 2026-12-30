# Editing the decks

[简体中文](改牌说明.md) · **English**

Quit the Mac host and back up the `牌库` folder before editing. Use a plain text editor, save the corresponding JSON as UTF-8, then restart. Players in the new room automatically use the host's decks.

Both interface languages share the same data. Keep the Chinese filenames, field names and placeholders. Built-in English translations match the original text. If you change wording or add cards, add the matching English text to the translation dictionaries in the source as well.

The Mac app reads `牌库` beside `Life Orbit.app`. Move them together. If the entire folder is missing, the app falls back to its built-in decks. Older `行情.json` files without `股票` use the built-in stock list. For older `逆流.json` files without a top-level `保障` dictionary, the app uses built-in protection settings and restores tags on cards matching the original title and category. When running from source, edit the JSON in `work/v7/cards`, keep the stock list and run `npm start` from the project root.

## Where to edit

The default set has 1,848 event and project cards across 15 categories, 24 protection items, 120 careers, 120 potential partners and 144 dreams. All prices and income figures are game values in CNY.

| Deck filename without `.json` | Location | Default size |
| --- | --- | --- |
| `副业` Side gigs, `金融` Finance, `房产` Property, `企业` Business, `觉察` Reflection | Top-level array | 120 each |
| `机会` Opportunity, `慈善` Charity, `行情` Market, `起点` Start, `精力补给` Recharge, `重启` Restart | `牌` array | 120 each |
| `行情` Market | `股票` array | 6 simulated stocks |
| `结婚` Marriage, `生子` Children, `结算日` Payday | `牌` array | 120 each |
| `逆流` Adversity | `牌` array and category options | 168 |
| `逆流` Adversity | Top-level `保障` dictionary | 24 items, including 5 reusable ones |
| `伴侣` Partners | Top-level array | 120 |
| `职业` Careers | Top-level array | 120 across 12 industries |
| `梦想` Dreams | `目标` array | 144 across 11 themes |

Human and computer players share each deck in a room. Among cards the current player qualifies for, the game draws randomly from those seen least often. If eligibility stays the same, every card appears before any repeats. A new game resets the counts. Players can choose the same career or dream at setup.

To add a card, copy a complete object including its braces and give it a title unique to that deck. Separate neighboring objects with a comma. Omit the comma after the last object. Each random deck supports 1–2,000 cards. Removing cards shortens the rotation.

## Charity and life events

- **Charity.** Set `捐赠百分比` to 1–100 for the percentage of total household monthly income donated for a Silver Wing. A card's `行动` is a volunteer alternative. It costs 1–10 personal energy and can add contacts, skill and happiness. Volunteering costs no cash and earns no wing. Players can pass on both options.
- **Payday.** Multiply monthly cash flow by the number of Paydays crossed. Draw at most one temporary event per roll. Apply `额外收支` only once. Positive values add cash, negative values deduct it and zero leaves it unchanged. Supply both `行动` and `变化` for an optional choice or omit both. Passing Payday gives no energy. Landing exactly on it allows a player to pay 10% of total monthly income and roll one die to recover 1–6 energy, capped at 10. Older fixed energy-boost activities no longer appear. Affordability uses the balance after settlement. A bonus option is disabled if all attributes it would improve are full. Players confirm by clicking. The legacy `口令` field is unused. On timeout, positive cash flow and extra gains are forfeited, while negative cash flow and temporary expenses still apply.
- **Partners.** Unmarried players draw a candidate only when they reveal a Marriage card. Give each entry a unique `姓名` (name), `职业` (occupation) and `故事` (story). Set `形象` (avatar) to 0–11, `肤色` (skin tone) to 0–5 and `发长` (hair length) to 0–2. The player's private draw history keeps the profile and randomized finances for that game.
- **Marriage and children.** The standard choice uses the top-level rules. The action choice adds its own changes to those rules. Pick one or skip both. Married players encounter an anniversary on Marriage spaces. For each of the partner's cash, salary and expenses, the difference between maximum and minimum must be divisible by the step size. Unmarried players may adopt on a Children space. Each child adds a separate monthly expense. Marriage, birth, adoption and divorce scene lines can contain up to 32 characters each. Divorce in the marital crisis section of Adversity uses different lines for families with and without children.
- **Changes on Marriage, Children and Payday cards.** You may deduct cash, raise or lower energy, and increase contacts, skill or happiness. At least one change must be nonzero.
- **Start and Recharge.** Name the free and paid activities on each card and set the paid cost and recovery. The free recovery amount uses `精力恢复` inside the top-level `休息` object. Players in debt can repay principal. **Restart** uses the name and recovery on each card. Players returning to work also see the top-level reemployment story. Legacy single-card files containing only top-level rules still load.

## Investment and adversity

- **Opportunity.** Research fees come from the four amounts at the top. The investment choice uses the `金融` fee and has equal odds of revealing a stock or another financial project. Monthly income adjustments never affect dividends per lot. Each `方向` identifies one project category. Set `月入修正百分比` to −99 through 100. The modifier applies only if that category is investigated on this draw. The game varies base income, applies the percentage adjustment, multiplies by the difficulty factor, then rounds to a whole yuan with a minimum of 1. Existing holdings stay unchanged. If a player passes on a side gig or business, eligible players have 15 seconds to take over the same project at the same income using their own resources.
- **Side gigs, finance, business and property.** Total price and base monthly income must be positive. Loan and income variation percentages range from 0 to 99. Partners on a side gig or business share costs and returns but each must meet the full energy, skill and contact requirements.
- **Reflection.** Use 2–6 uniquely named options per card. `变化` may change cash, salary, monthly expenses, energy, skill, contacts or happiness. At least one value must be nonzero. Salary changes during unemployment take effect when the player returns to work.
- **Stocks.** Set 1–12 simulated stocks in `行情.json`. Each `代码` is 3–6 uppercase letters or digits and starts with a letter. `名称` is at most 8 characters. Codes and names must each be unique. `起始股价` ranges from CNY 1 to 10,000 per share. A lot is 100 shares. `每手月分红` ranges from CNY 0 to 10,000 per lot per month. Both amounts must be integers. Each Stock or Market draw opens trading in one designated stock at the same price for the table. Each player can buy once, sell once or pass. All participating online human players must confirm. Disconnected players have 30 seconds to reconnect. Play ends at age 60. Set `关联类别` to `副业`, `金融`, `房产` or `企业`.
- **Market.** Choose one of those four categories or `全部` (all). Set `变动百分比` to −100 through 100. When revealed, the card changes matching stock prices by that percentage. Other stocks fluctuate independently. `全部` affects every stock. Prices are shared and portfolio values update accordingly. Dividends per lot stay fixed. Only the drawing player's matching non-stock projects receive the monthly income adjustment. The review and observation options use Reflection change fields.
- **Protection odds.** In `机会.json`, `保障概率百分比` defaults to 20 and accepts integers from 0 to 100. Each Opportunity landing is independent. Revealing a card is free. A player may buy the offered item or pass. Owned items cannot appear again. Players who hold every item proceed to normal research.
- **Protection coverage.** Under the top-level `保障` dictionary in `逆流.json`, add an identifier of 1–12 Chinese characters with `名称` (name), a positive integer `费用` (cost) and `说明` (description). Add `"保障": "该标识"` to each covered card, replacing `该标识` with that identifier. Items with no matching events are excluded. Illness always uses `保险`. The `坡道` item applies only to family events. Protection normally expires after one use. Add `"可重复": true` for repeat use during the game. Legacy ramps are reusable by default.
- **Timing.** After revealing an Adversity card, the player must open their protection list and activate the matching item before choosing another response or timing out.
- **Adversity.** The default deck contains 120 unrestricted cards, 16 marital crises for married players, 16 job losses for employed players with a salary and 16 events requiring children. Set `需有子女` to `true` for parents only. Accident, illness and family events require positive costs. Keep at least one unrestricted card.

## Careers and dreams

Use 1–256 careers and 4–256 dreams. Names must be unique within a deck and at most 16 characters long. Both decks accept `分类` (category) up to 12 characters. Identical categories are grouped together and missing categories go under Other. Append items to preserve existing voice selection numbers. Random selection covers the whole deck. Browsing categories leaves the chosen item unchanged.

A dream's `费用` is the positive whole-yuan amount deducted. Dreams costing CNY 500,000 or more also appear in the high-cost filter. An optional `愿景` of up to 80 characters appears when the dream is selected and on Dream spaces. The compass assigns the four Dream spaces in rotation by file order. Players can pay cash on any Dream space in Freedom. Asset valuations do not count toward payment.

## Budget and difficulty

Players begin in Standard. Salary includes both spouses' wages. Side gig income includes solo earnings and partnership shares. Financial investments, property, businesses and monthly stock dividends produce passive income. Stock price movements and sale proceeds do not count toward monthly passive income. Enter Freedom when monthly passive income exceeds total monthly expenses. Players in Adversity are assessed after Restart.

In `职业.json`, `月支出` covers personal living costs including tax and housing. Loan payments are separate. See the product manager entry for the optional `账单` object. Credit card balances count toward total debt and the rest appears as other debt. Principal payments clear credit card balances first. Monthly payments scale with the remaining principal and round up. A per-child monthly expense in `账单` overrides the Children deck default. Careers without a detailed bill and new borrowing use monthly interest equal to the balance divided by 250, rounded up.

The setup screen shows the five difficulty levels. Keep standard values in the career deck. Starting cash and personal expenses scale at setup. Project income scales at the time of the draw. The Adversity cost factor applies to base charges for illness, accident and family cards.

## Before saving

Use whole yuan with an absolute limit of 100 million. Enter integer percentages without percent signs. Requirements, costs and recovery for energy, skill, contacts and happiness usually range from 0 to 10. Changes range from −10 to 10. Titles allow up to 48 characters, stories and outcomes 500, and option names 32.

Preserve field names and placeholders such as `{金额}` and `{月现金流}`. When changing amounts, check numbers written directly into stories and outcomes. Use straight double quotes and omit comments or scripts. Each file has a 4 MB limit. If the host reports a loading error, correct the indicated file, entry or field before restarting.
