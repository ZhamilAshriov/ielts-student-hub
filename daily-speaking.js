import { doc, setDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "./firebase.js";
import { playSound, setSoundsRecording } from "./sounds.js";
import { store } from "./store.js";
import { escapeHtml, getTodayStr, notify } from "./utils.js";

// ============================================================
// 1. PART 1 TOPIC BANK (18 TOPICS × 4 QUESTIONS = 72 QUESTIONS)
//    Daily set picks 3 distinct topics = 12 Part 1 questions
// ============================================================
export const PART1_TOPICS = [
  {
    topic: "Work & Studies",
    questions: [
      "Do you work or are you a student?",
      "What do you like most about your studies or job?",
      "What is the most challenging part of your daily routine?",
      "Do you plan to stay in the same field in the future?"
    ]
  },
  {
    topic: "Home & Neighbourhood",
    questions: [
      "Do you live in a house or an apartment?",
      "Which room do you spend the most time in, and why?",
      "What do you like most about your neighbourhood?",
      "Would you like to change anything about the area where you live?"
    ]
  },
  {
    topic: "Daily Routines",
    questions: [
      "Are you a morning person or a night owl?",
      "Do you follow the same routine every weekday?",
      "Has your daily routine changed compared to a few years ago?",
      "What part of your day do you enjoy the most?"
    ]
  },
  {
    topic: "Hobbies & Free Time",
    questions: [
      "What do you usually do in your free time?",
      "Do you prefer spending free time alone or with friends?",
      "Is there a hobby you would like to take up in the future?",
      "Do you think people have enough free time nowadays?"
    ]
  },
  {
    topic: "Music & Concerts",
    questions: [
      "What kinds of music do you enjoy listening to?",
      "When do you usually listen to music?",
      "Have your music tastes changed since you were younger?",
      "Have you ever been to a live concert? Would you like to go?"
    ]
  },
  {
    topic: "Books & Reading",
    questions: [
      "Do you enjoy reading books in your spare time?",
      "Do you prefer physical books or e-books?",
      "What kind of stories or articles do you like reading most?",
      "Did your parents read to you when you were a child?"
    ]
  },
  {
    topic: "Food & Cooking",
    questions: [
      "What is your favourite kind of food?",
      "Do you know how to cook, or do you prefer someone else to cook?",
      "Is there a dish that reminds you of your childhood?",
      "Do you think home-cooked meals are healthier than restaurant food?"
    ]
  },
  {
    topic: "Weather & Seasons",
    questions: [
      "What kind of weather do you like the most?",
      "Does the weather affect your mood or energy levels?",
      "Which season is the best time to visit your hometown?",
      "What do people in your city usually do on very hot or cold days?"
    ]
  },
  {
    topic: "Technology & Smartphones",
    questions: [
      "How often do you use your smartphone during the day?",
      "What app do you use the most, and why?",
      "Could you spend an entire weekend without using your phone?",
      "How has technology changed the way students learn today?"
    ]
  },
  {
    topic: "Transport & Commuting",
    questions: [
      "How do you usually travel to school or work?",
      "What do you like or dislike about public transport in your city?",
      "Do you prefer walking or taking a bus for short distances?",
      "How could traffic in your hometown be improved?"
    ]
  },
  {
    topic: "Friends & Family",
    questions: [
      "Do you have a small circle of close friends or a large group?",
      "How often do you spend time with your extended family?",
      "What qualities do you value most in a good friend?",
      "Do you think it is harder to make friends as people get older?"
    ]
  },
  {
    topic: "Sports & Exercise",
    questions: [
      "Do you do any regular sports or physical exercise?",
      "What sports are most popular in your country?",
      "Do you prefer watching sports on TV or playing them yourself?",
      "How do you stay active when you are busy with school or work?"
    ]
  },
  {
    topic: "Shopping & Online Purchases",
    questions: [
      "Do you enjoy shopping in physical stores or online?",
      "What was the last thing you bought for yourself?",
      "Do you usually compare prices before buying something expensive?",
      "Are there any items you would never buy online?"
    ]
  },
  {
    topic: "Travel & Holidays",
    questions: [
      "Do you prefer relaxing beach holidays or active city trips?",
      "What kind of places do you enjoy visiting most?",
      "Do you like planning trips in detail or being spontaneous?",
      "Is there a country you have always wanted to visit?"
    ]
  },
  {
    topic: "Sleep & Rest",
    questions: [
      "How many hours of sleep do you usually get on weekdays?",
      "Do you find it easy to fall asleep at night?",
      "Do you ever take a short nap during the afternoon?",
      "What helps you wind down before going to bed?"
    ]
  },
  {
    topic: "Photos & Memories",
    questions: [
      "Do you take a lot of photos on your phone?",
      "Do you prefer taking photos of people or places?",
      "Do you ever print out photographs, or keep them digitally?",
      "Why do you think people like sharing photos on social media?"
    ]
  },
  {
    topic: "Mornings & Weekends",
    questions: [
      "What is the first thing you usually do after waking up?",
      "Do you prefer busy weekends or quiet ones at home?",
      "Do you wake up at the same time on weekends as on weekdays?",
      "How do you usually recharge before a new week begins?"
    ]
  },
  {
    topic: "Environment & Nature",
    questions: [
      "Do you enjoy spending time in parks or natural areas?",
      "Are there enough green spaces in the area where you live?",
      "Do you do anything in your daily life to help the environment?",
      "What outdoor place near your city would you recommend to visitors?"
    ]
  }
];

// ============================================================
// 2. PART 2 + PART 3 SETS (30 CONNECTED SETS = FULL MONTH CYCLE)
//    Each set: 1 Cue Card + 8 connected Part 3 questions
// ============================================================
export const PART2_PART3_SETS = [
  {
    id: "sp-01",
    theme: "Learning a Difficult Skill",
    cueCard: {
      prompt: "Describe a useful skill you learned that was difficult at first.",
      bullets: [
        "what the skill was",
        "how and where you learned it",
        "why it was difficult at first",
        "and explain how you felt once you mastered it."
      ]
    },
    part3: [
      "Why do some people pick up new practical skills faster than others?",
      "Is it easier to learn a difficult skill from a teacher or through online videos?",
      "What skills do you think will become most valuable over the next ten years?",
      "Do children learn new habits and skills differently from adults?",
      "Should schools spend more time teaching practical life skills than academic theory?",
      "How important is making mistakes when trying to master something new?",
      "Do people today have less patience for learning complex skills because of technology?",
      "How can employers encourage older workers to keep developing new skills?"
    ]
  },
  {
    id: "sp-02",
    theme: "A Person Who Inspired You",
    cueCard: {
      prompt: "Describe a person who has inspired you to do something positive.",
      bullets: [
        "who this person is",
        "how you know or learned about them",
        "what they did that inspired you",
        "and explain how they influenced your decisions or mindset."
      ]
    },
    part3: [
      "Who tends to have a stronger influence on teenagers: parents, teachers, or celebrities?",
      "Do you think public figures have a responsibility to be good role models?",
      "Why do people often admire individuals who overcame serious hardships?",
      "Has social media changed the types of role models young people look up to?",
      "Can ordinary people inspire their communities just as much as famous leaders?",
      "What qualities make someone genuinely respected rather than merely popular?",
      "Do young people today need mentors more than previous generations did?",
      "Is it healthy to imitate successful people closely, or should individuals forge their own path?"
    ]
  },
  {
    id: "sp-03",
    theme: "A Place You Visited Recently",
    cueCard: {
      prompt: "Describe an interesting place you visited recently (not your hometown).",
      bullets: [
        "where this place is",
        "when and why you went there",
        "what you saw and did there",
        "and explain why you found it memorable."
      ]
    },
    part3: [
      "Why do people enjoy visiting places that are very different from where they live?",
      "How has mass tourism affected popular historic cities around the world?",
      "Do you think travel genuinely broadens a person's perspective?",
      "What are the advantages of travelling independently compared to taking guided tours?",
      "Should governments limit visitor numbers to protect fragile natural sites?",
      "Why do some people prefer travelling abroad instead of exploring their own country?",
      "How has social media influenced which destinations become trendy?",
      "Do virtual tours or travel documentaries ever replace visiting a place in person?"
    ]
  },
  {
    id: "sp-04",
    theme: "An Important Decision",
    cueCard: {
      prompt: "Describe an important decision you had to make.",
      bullets: [
        "what the decision was",
        "when you had to make it",
        "what factors or advice you considered",
        "and explain whether you think it was the right choice."
      ]
    },
    part3: [
      "Why do some people find it so difficult to make major life decisions?",
      "Should teenagers be allowed to make major academic choices on their own?",
      "Do people make better decisions when they follow logic or intuition?",
      "How has the internet made everyday decision-making both easier and more stressful?",
      "At what age do people generally become ready to make independent financial decisions?",
      "Is it wise to ask many people for advice before choosing a career path?",
      "How do cultural values shape whether decisions are made individually or by families?",
      "What can people learn from regretting a past decision?"
    ]
  },
  {
    id: "sp-05",
    theme: "Useful Technology",
    cueCard: {
      prompt: "Describe a piece of technology you find very useful in your daily life.",
      bullets: [
        "what it is",
        "when you started using it",
        "how you use it on a regular basis",
        "and explain why life would be harder without it."
      ]
    },
    part3: [
      "Which technological invention has had the biggest impact on education in the last decade?",
      "Do you think modern gadgets have made people more productive or more distracted?",
      "Why do older generations sometimes feel reluctant to adopt new technologies?",
      "How might artificial intelligence change everyday office jobs in the coming years?",
      "Should there be stricter limits on screen time for children under twelve?",
      "Are people becoming too dependent on devices for basic skills like memory and navigation?",
      "What are the environmental drawbacks of upgrading phones and laptops every two years?",
      "How can governments help ensure equal access to digital technology in rural areas?"
    ]
  },
  {
    id: "sp-06",
    theme: "A Memorable Celebration",
    cueCard: {
      prompt: "Describe a memorable celebration or special event you attended.",
      bullets: [
        "what the occasion was",
        "where and when it took place",
        "who was there and what happened",
        "and explain why it stands out in your memory."
      ]
    },
    part3: [
      "Why are traditional celebrations important for maintaining cultural identity?",
      "Have weddings and family parties become more expensive than they used to be?",
      "Do young people value national holidays as much as older generations do?",
      "Why do some people prefer celebrating milestones quietly rather than throwing big parties?",
      "How do global festivals and online trends influence local celebrations?",
      "Should companies give employees extra days off for cultural or family celebrations?",
      "Do you think modern celebrations focus too much on taking photos instead of enjoying the moment?",
      "What makes a community event successful in bringing different generations together?"
    ]
  },
  {
    id: "sp-07",
    theme: "A Book, Film, or Podcast",
    cueCard: {
      prompt: "Describe a book, film, or podcast that made a strong impression on you.",
      bullets: [
        "what it is and what it is about",
        "when and why you decided to read, watch, or listen to it",
        "what stood out about it",
        "and explain why you would recommend it to others."
      ]
    },
    part3: [
      "Why do many people prefer watching short videos over reading full-length books today?",
      "Do film adaptations usually do justice to the original books they are based on?",
      "How important is storytelling in teaching children empathy and moral values?",
      "What makes a documentary more trustworthy than opinions on social media?",
      "Should schools include more contemporary books alongside classic literature?",
      "Why do podcasts and audiobooks become so popular among commuters and students?",
      "Can fiction help readers understand real-world social issues better than news reports?",
      "How has streaming changed the way people talk about movies with friends?"
    ]
  },
  {
    id: "sp-08",
    theme: "A Future Goal",
    cueCard: {
      prompt: "Describe a personal or academic goal you hope to achieve in the next few years.",
      bullets: [
        "what the goal is",
        "why it is important to you",
        "what steps you are taking to reach it",
        "and explain what challenges you expect to face."
      ]
    },
    part3: [
      "Why is it helpful to set short-term milestones instead of only long-term goals?",
      "Do ambitious people always feel happier than those who prefer a simple life?",
      "How does family support affect whether a student reaches their academic goals?",
      "Why do so many people abandon their New Year's resolutions within a few weeks?",
      "Should schools teach goal-setting and time management as formal subjects?",
      "Is it better to compete against others or focus solely on personal improvement?",
      "How can failure sometimes strengthen a person's long-term ambition?",
      "Do you think young people today feel more pressure to succeed early than in the past?"
    ]
  },
  {
    id: "sp-09",
    theme: "Someone Who Helped You",
    cueCard: {
      prompt: "Describe a time when someone helped you solve a difficult situation.",
      bullets: [
        "who helped you",
        "what the situation was",
        "how they helped you",
        "and explain how you felt toward them afterwards."
      ]
    },
    part3: [
      "Why do some people hesitate to ask others for help even when they need it?",
      "Do you think people living in big cities are less willing to help strangers?",
      "How can schools encourage students to help each other instead of only competing?",
      "Is volunteering best motivated by personal satisfaction or by a sense of civic duty?",
      "Why are small everyday favours sometimes more meaningful than expensive gifts?",
      "How has online technology made it easier to organise community support?",
      "Should governments reward citizens who regularly volunteer in their neighbourhoods?",
      "In what ways can helping others benefit the helper's own mental wellbeing?"
    ]
  },
  {
    id: "sp-10",
    theme: "A Crowded Place",
    cueCard: {
      prompt: "Describe a very crowded place you went to.",
      bullets: [
        "where it was",
        "when and why you went there",
        "what the atmosphere was like",
        "and explain how you felt about being there."
      ]
    },
    part3: [
      "Why do some people actually enjoy the energy of crowded events like concerts or festivals?",
      "What problems arise when cities grow too densely populated?",
      "How can urban planners design public spaces so they feel comfortable even when busy?",
      "Why do people often feel less polite or more impatient in crowded environments?",
      "Is living in a large crowded city worth the trade-off for better job opportunities?",
      "How has online shopping changed foot traffic in traditional city centres and malls?",
      "Should governments invest more in public parks inside busy urban districts?",
      "What safety measures should organisers prepare for large public gatherings?"
    ]
  },
  {
    id: "sp-11",
    theme: "Trying Something New",
    cueCard: {
      prompt: "Describe a time when you tried a completely new activity for the first time.",
      bullets: [
        "what the activity was",
        "where and with whom you tried it",
        "what happened during your first attempt",
        "and explain whether you continued doing it afterwards."
      ]
    },
    part3: [
      "Why do adults tend to become more hesitant to try unfamiliar activities than children?",
      "How important is stepping outside your comfort zone for personal growth?",
      "Do schools give students enough opportunities to explore non-academic interests?",
      "Why do many people give up on a new hobby after just a couple of weeks?",
      "Is it better to learn something new alongside friends or completely independently?",
      "How do social media videos influence people to try unusual hobbies or challenges?",
      "What risks come with chasing constant novelty instead of developing deep focus?",
      "Do creative activities help reduce stress more effectively than passive entertainment?"
    ]
  },
  {
    id: "sp-12",
    theme: "A Healthy Habit",
    cueCard: {
      prompt: "Describe a healthy habit you have or would like to develop.",
      bullets: [
        "what the habit is",
        "how you started or plan to start it",
        "why you believe it is beneficial",
        "and explain how difficult it is to stay consistent."
      ]
    },
    part3: [
      "Why do people often know what is healthy for them yet fail to do it consistently?",
      "Should governments tax unhealthy foods to encourage better public health?",
      "How has modern office and study culture contributed to more sedentary lifestyles?",
      "Do schools teach enough practical nutrition and mental health habits?",
      "Is mental health given the same level of attention as physical health in your country?",
      "How can habit-tracking apps help — or sometimes frustrate — people trying to improve?",
      "Who bears greater responsibility for children's fitness: parents or schools?",
      "What small daily changes tend to make the biggest difference to long-term wellbeing?"
    ]
  },
  {
    id: "sp-13",
    theme: "Solving a Problem",
    cueCard: {
      prompt: "Describe a time when you solved a practical problem in a clever or creative way.",
      bullets: [
        "what the problem was",
        "what caused it",
        "how you found a solution",
        "and explain what you learned from the experience."
      ]
    },
    part3: [
      "Why is critical thinking considered one of the most essential skills in modern jobs?",
      "Do current school exams reward problem-solving or mostly memorisation?",
      "Is it easier to solve complex problems alone or as part of a diverse team?",
      "How can stress or time pressure affect the quality of a person's reasoning?",
      "Why do people sometimes stick with an outdated solution instead of testing a new idea?",
      "Can artificial intelligence replace human judgment when solving ethical dilemmas?",
      "How should parents encourage young children to solve minor problems independently?",
      "What role does curiosity play in innovation and scientific discovery?"
    ]
  },
  {
    id: "sp-14",
    theme: "An Influential Teacher",
    cueCard: {
      prompt: "Describe a teacher who made a positive difference in your education.",
      bullets: [
        "who this teacher was and what they taught",
        "what their teaching style was like",
        "what you remember most clearly about their lessons",
        "and explain why they stood out from other teachers."
      ]
    },
    part3: [
      "What qualities separate an unforgettable teacher from an average one?",
      "Do you think strict discipline or encouragement produces better results in class?",
      "Will online courses and AI tutors ever fully replace human teachers?",
      "Why do some talented graduates choose not to enter the teaching profession?",
      "How should class sizes be managed to give students more individual attention?",
      "Should students be allowed to evaluate their teachers' performance anonymously?",
      "How important is it for teachers to connect classroom theory to real life?",
      "Are university lecturers expected to teach differently from high school teachers?"
    ]
  },
  {
    id: "sp-15",
    theme: "An Interesting Job",
    cueCard: {
      prompt: "Describe an interesting job that you think would be rewarding to do.",
      bullets: [
        "what the job is",
        "what skills or qualifications it requires",
        "what people in this role do every day",
        "and explain why you find it appealing."
      ]
    },
    part3: [
      "What matters more to young graduates today: a high salary or job satisfaction?",
      "How is remote work changing the way employees measure work-life balance?",
      "Why do some traditional professions struggle to attract younger workers?",
      "Should students gain practical work experience before choosing a university major?",
      "How likely is it that people will change careers multiple times in one lifetime?",
      "Are creative jobs valued fairly compared to technical or business careers?",
      "What responsibilities do employers have for preventing employee burnout?",
      "How can schools prepare students for jobs that do not even exist yet?"
    ]
  },
  {
    id: "sp-16",
    theme: "A Moment of Pride",
    cueCard: {
      prompt: "Describe a time when you achieved something you felt proud of.",
      bullets: [
        "what you achieved",
        "how long you worked toward it",
        "what obstacles you had to overcome",
        "and explain why it meant so much to you."
      ]
    },
    part3: [
      "How important is praise and recognition for keeping students motivated?",
      "Is there a healthy difference between confidence and arrogance?",
      "Why do some people struggle to feel proud even after major accomplishments?",
      "Should parents reward children with money for getting good grades at school?",
      "Do team achievements feel more rewarding than individual victories?",
      "How does comparing yourself with others on social media affect self-esteem?",
      "Why is celebrating small daily progress often overlooked?",
      "What values should societies prioritise more than wealth and status when defining success?"
    ]
  },
  {
    id: "sp-17",
    theme: "A Quiet Place to Relax",
    cueCard: {
      prompt: "Describe a quiet place where you enjoy relaxing or studying.",
      bullets: [
        "where this place is",
        "how often you go there",
        "what you usually do there",
        "and explain why this place feels peaceful to you."
      ]
    },
    part3: [
      "Why is noise pollution becoming a bigger problem in modern cities?",
      "Do you think libraries will remain important in the digital age?",
      "How does a person's physical surroundings affect their ability to concentrate?",
      "Why do many people find it hard to sit in silence without checking their phone?",
      "Should cities create designated quiet zones in parks and public transport?",
      "Is spending time alone necessary for creativity and emotional balance?",
      "How do open-plan offices affect productivity compared to private rooms?",
      "Why do people often feel drawn to nature when they are mentally exhausted?"
    ]
  },
  {
    id: "sp-18",
    theme: "A Traditional Custom",
    cueCard: {
      prompt: "Describe a traditional custom or practice from your country that you value.",
      bullets: [
        "what the custom is",
        "how and when people practise it",
        "what meaning it carries",
        "and explain why you think it is worth preserving."
      ]
    },
    part3: [
      "Why are some local traditions gradually fading among younger generations?",
      "Can globalisation and the preservation of local culture coexist smoothly?",
      "Should schools actively teach students about traditional crafts, music, and history?",
      "Is it possible for a tradition to adapt to modern life without losing its meaning?",
      "Why do tourists often seek out authentic cultural experiences over modern attractions?",
      "What role do grandparents play in passing values down to children?",
      "Are there any outdated customs that societies are better off moving past?",
      "How can digital media help document and revive endangered traditions or languages?"
    ]
  },
  {
    id: "sp-19",
    theme: "Waiting for Something",
    cueCard: {
      prompt: "Describe a time when you had to wait patiently for something important.",
      bullets: [
        "what you were waiting for",
        "how long the wait lasted",
        "how you spent your time while waiting",
        "and explain how you felt when the wait finally ended."
      ]
    },
    part3: [
      "Why do people seem less patient today than they were twenty years ago?",
      "How have instant delivery and streaming changed people's expectations of time?",
      "Is patience a personality trait people are born with, or a skill that can be trained?",
      "In what professions is patience absolutely critical?",
      "How can businesses make waiting times feel less frustrating for customers?",
      "Do children who learn to delay gratification tend to succeed more later in life?",
      "Why does waiting without knowing an exact timeframe feel harder than a long scheduled wait?",
      "What activities help people turn waiting time into productive or restful moments?"
    ]
  },
  {
    id: "sp-20",
    theme: "A Useful App or Website",
    cueCard: {
      prompt: "Describe an app or website that helps you learn, stay organised, or save time.",
      bullets: [
        "what it is called and what it does",
        "how you first discovered it",
        "how frequently you use it",
        "and explain what makes it better than alternatives."
      ]
    },
    part3: [
      "What makes educational apps genuinely effective rather than just distracting?",
      "Should schools integrate smartphones and learning apps into everyday lessons?",
      "How concerned should users be about personal data privacy on free apps?",
      "Why do some digital tools make life feel busier instead of actually saving time?",
      "Are paper notebooks still useful in an era of cloud notes and calendars?",
      "How do algorithm-driven feeds affect what teenagers believe and care about?",
      "Should companies be held responsible for designing intentionally addictive apps?",
      "What features make software accessible and easy to use for older adults?"
    ]
  },
  {
    id: "sp-21",
    theme: "Working in a Team",
    cueCard: {
      prompt: "Describe a time when you worked in a team to complete a project or task.",
      bullets: [
        "what the project was",
        "who was in your team and what your role was",
        "what challenges the team faced",
        "and explain how well you worked together."
      ]
    },
    part3: [
      "Why do employers value teamwork skills almost as much as technical qualifications?",
      "What are the most common reasons group projects fail at school or university?",
      "How can a good leader handle disagreements fairly inside a team?",
      "Are people more creative when brainstorming alone or in a group?",
      "What challenges arise when teams collaborate across different time zones and cultures?",
      "Should group assignments give everyone the same grade or individual marks?",
      "Is it better to have team members with similar strengths or contrasting styles?",
      "How does remote work affect trust and communication within a team?"
    ]
  },
  {
    id: "sp-22",
    theme: "A Sport or Activity to Try",
    cueCard: {
      prompt: "Describe a sport or physical activity you have never tried but would like to learn.",
      bullets: [
        "what the activity is",
        "how you first became interested in it",
        "what equipment or training it requires",
        "and explain why you want to try it."
      ]
    },
    part3: [
      "Why do some sports become globally popular while others stay strictly regional?",
      "Should competitive sports be compulsory in secondary school PE classes?",
      "Do professional athletes deserve the enormous salaries some of them earn?",
      "How do individual sports build different character traits from team sports?",
      "Why do many adults stop playing sports after graduating from university?",
      "Can esports ever be regarded as equal to traditional physical sports?",
      "How can cities encourage ordinary citizens to cycle or walk more often?",
      "What risks come with pushing young athletes to train too intensely?"
    ]
  },
  {
    id: "sp-23",
    theme: "A Meaningful Gift",
    cueCard: {
      prompt: "Describe a thoughtful gift you gave to someone close to you.",
      bullets: [
        "who you gave the gift to",
        "what the occasion was",
        "why you chose that specific gift",
        "and explain how the person reacted."
      ]
    },
    part3: [
      "Why do handmade or personalised gifts often mean more than expensive ones?",
      "Is giving experiences such as concert tickets better than giving physical objects?",
      "How do advertisements pressure people to overspend during holidays?",
      "Do gift-giving traditions differ noticeably between cultures and generations?",
      "When is giving cash or a gift card considered practical rather than lazy?",
      "How early should children learn the value of gratitude rather than expecting gifts?",
      "Why do some people feel anxious when choosing gifts for others?",
      "What environmental waste is caused by excessive packaging and unwanted presents?"
    ]
  },
  {
    id: "sp-24",
    theme: "A Change in Your Local Area",
    cueCard: {
      prompt: "Describe a noticeable change that has happened in your city or neighbourhood.",
      bullets: [
        "what the change was",
        "when it took place",
        "how it affected local residents",
        "and explain whether you think it was positive overall."
      ]
    },
    part3: [
      "Why is it difficult for growing cities to balance modernisation with historic preservation?",
      "Should local residents have a direct vote on major urban construction projects?",
      "How do better public transport links change the economy of a neighbourhood?",
      "What are the drawbacks of replacing small local shops with large chain stores?",
      "Do young people and elderly residents tend to want different things from their city?",
      "How can fast urban development affect air quality and green space?",
      "What makes a neighbourhood feel like a true community rather than just a place to sleep?",
      "How might cities look different twenty years from now because of climate change?"
    ]
  },
  {
    id: "sp-25",
    theme: "A Delay or Getting Lost",
    cueCard: {
      prompt: "Describe a time when your plans were disrupted by a delay or getting lost.",
      bullets: [
        "where you were trying to go",
        "what went wrong",
        "how you resolved the situation",
        "and explain how you felt during and after the experience."
      ]
    },
    part3: [
      "Why do unexpected travel delays tend to stress people out so intensely?",
      "How have GPS and map apps reduced — or created — new problems when travelling?",
      "Should cities prioritise punctuality and reliability over expanding new transit routes?",
      "How can people stay calm when plans fall apart unexpectedly?",
      "Why is being consistently punctual respected in some cultures more than others?",
      "Do travellers learn more when everything goes smoothly or when plans go slightly wrong?",
      "What compensation should airlines or train companies owe passengers for major delays?",
      "Is it still useful to teach children how to read a physical map?"
    ]
  },
  {
    id: "sp-26",
    theme: "An Old Object or Photo",
    cueCard: {
      prompt: "Describe an old object or photograph that your family has kept for a long time.",
      bullets: [
        "what it is and how old it is",
        "where it is kept",
        "what story or memory is linked to it",
        "and explain why it is valuable to your family."
      ]
    },
    part3: [
      "Why do people attach strong emotional value to ordinary old objects?",
      "Do you think museums should be free for all visitors, including tourists?",
      "How has digital storage changed the way families preserve their history?",
      "Are old buildings always worth restoring, or is demolition sometimes more practical?",
      "What can younger generations learn from objects used fifty or a hundred years ago?",
      "Why do vintage fashion and retro items periodically become popular again?",
      "What distinguishes meaningful history preservation from hoarding old things?",
      "How might historians in the future study our era if most records are digital?"
    ]
  },
  {
    id: "sp-27",
    theme: "Saving Money",
    cueCard: {
      prompt: "Describe a time when you saved money to buy something or pay for an experience.",
      bullets: [
        "what you were saving for",
        "how long it took you to save enough",
        "what sacrifices or habits helped you save",
        "and explain how you felt when you finally reached your target."
      ]
    },
    part3: [
      "Should personal finance and budgeting be compulsory subjects in high school?",
      "Why has cashless payment made it easier for people to overspend impulsively?",
      "At what age should parents start giving teenagers pocket money or small budgets?",
      "Do young adults today find it harder to save for big goals like housing?",
      "What influences people more when spending money: necessity or social status?",
      "Is buying second-hand goods becoming more socially acceptable among young people?",
      "How can advertising manipulate consumers into feeling they need unnecessary items?",
      "Why do some people prefer spending on short-term comfort rather than long-term security?"
    ]
  },
  {
    id: "sp-28",
    theme: "An Important Rule",
    cueCard: {
      prompt: "Describe an important rule at your school, workplace, or home.",
      bullets: [
        "what the rule is",
        "who introduced it and who has to follow it",
        "why it exists",
        "and explain whether you think it is fair and effective."
      ]
    },
    part3: [
      "Why do societies need clear rules and laws even when most people want to do the right thing?",
      "Are strict school rules helpful for preparing students for adulthood, or too restrictive?",
      "What makes people more likely to follow a rule: fear of punishment or understanding its purpose?",
      "Should mobile phones be completely banned inside school classrooms?",
      "How do workplace dress codes and flexible hours reflect changing cultural values?",
      "When is it reasonable to challenge or update an existing rule?",
      "Do children learn responsibility better through clear boundaries or more freedom?",
      "How do unwritten social norms influence everyday behaviour just as strongly as laws?"
    ]
  },
  {
    id: "sp-29",
    theme: "Learning From a Mistake",
    cueCard: {
      prompt: "Describe a mistake you made that taught you an important lesson.",
      bullets: [
        "what the mistake was",
        "why it happened",
        "how you responded to fix it",
        "and explain how it changed your behaviour afterwards."
      ]
    },
    part3: [
      "Why do many students fear making mistakes in front of classmates?",
      "How can teachers build a classroom culture where errors are treated as feedback?",
      "Why do some adults find it harder to apologise or admit they were wrong?",
      "Is experience always the best teacher, or can people learn just as well from others' mistakes?",
      "How should parents react when children fail an important test despite working hard?",
      "Do workplaces punish small mistakes too harshly, limiting creativity and honesty?",
      "What makes constructive criticism genuinely useful rather than discouraging?",
      "Why do people sometimes repeat the same mistake even after understanding it?"
    ]
  },
  {
    id: "sp-30",
    theme: "An Environmental Issue",
    cueCard: {
      prompt: "Describe an environmental problem you have noticed in your city or country.",
      bullets: [
        "what the problem is",
        "what the main causes seem to be",
        "how it affects daily life",
        "and explain what realistic steps could help improve it."
      ]
    },
    part3: [
      "Which makes a bigger difference to the environment: individual habits or government laws?",
      "Why do many consumers still choose single-use plastics despite knowing the harm?",
      "How can cities persuade more drivers to switch to public transport or bicycles?",
      "Are environmental campaigns on social media genuinely effective or mostly superficial?",
      "Should wealthier nations provide more financial help to developing countries for green energy?",
      "How can businesses become more sustainable without passing excessive costs to shoppers?",
      "Why do economic concerns often push climate policies to the bottom of voters' priorities?",
      "What role should universities and schools play in building environmental awareness?"
    ]
  }
];

// ============================================================
// 3. DETERMINISTIC DAILY ROTATION (SAME SET FOR WHOLE GROUP)
// ============================================================
const MAX_LOCAL_TAKES_PER_SECTION = 5;
const MAX_HISTORY_DATES = 60;
const SECTION_LABELS = {
  part1: "Part 1",
  part2: "Part 2",
  part3: "Part 3"
};

let activeDateStr = getTodayStr();
let timerInterval = null;
let timerSecondsLeft = 0;
let timerMode = null; // "prep" | "speak" | null
const checkedQuestionKeys = new Set();

// Browser-only audio memory (never uploaded to Cloudinary/Firebase)
// Map<dateStr, { part1: Array<clip>, part2: Array<clip>, part3: Array<clip> }>
const localRecordingsByDate = new Map();
let lastOwnerStudentId = null;

// Active local recorder state (one section at a time)
let activeRecorder = null;
let activeStream = null;
let activeRecChunks = [];
let activeRecSection = null;
let activeRecDateStr = null;
let activeRecReplaceLast = false;
let activeRecInterval = null;
let activeRecStartedAt = 0;
let isStartingRec = false;
let startRecCancelled = false;

function getDayNumber(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function shiftDateStr(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle(arr, seed) {
  const copy = [...arr];
  const rand = mulberry32(seed);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickCycleSlice(pool, dayNum, count, salt = 0) {
  if (pool.length <= count) return [...pool];
  const daysPerCycle = Math.floor(pool.length / count);
  const safeMod = ((dayNum % daysPerCycle) + daysPerCycle) % daysPerCycle;
  const cycle = Math.floor(dayNum / daysPerCycle);
  const offset = safeMod * count;
  const shuffled = seededShuffle(pool, cycle * 9973 + salt * 131 + 17);
  return shuffled.slice(offset, offset + count);
}

export function getDailySpeakingSet(dateStr = getTodayStr()) {
  const dayNum = getDayNumber(dateStr);
  const part1Topics = pickCycleSlice(PART1_TOPICS, dayNum, 3, 1);
  const mainSet = pickCycleSlice(PART2_PART3_SETS, dayNum, 1, 2)[0];

  return {
    dateStr,
    dayNumber: ((((dayNum % PART2_PART3_SETS.length) + PART2_PART3_SETS.length) % PART2_PART3_SETS.length) + 1),
    part1Topics,
    part1Flat: part1Topics.flatMap((t) => t.questions),
    theme: mainSet.theme,
    cueCard: mainSet.cueCard,
    part3: mainSet.part3
  };
}

// ============================================================
// 4. TIMER & LOCAL-ONLY RECORDER HELPERS
// ============================================================
function formatSeconds(sec) {
  const safe = Math.max(0, Math.floor(sec));
  const m = String(Math.floor(safe / 60)).padStart(2, "0");
  const s = String(safe % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function playBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 660;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {
    // Ignore autoplay/audio restriction errors
  }
}

function getSupportedAudioFormat() {
  if (typeof MediaRecorder === "undefined") {
    return { mimeType: "", ext: "webm" };
  }
  const candidates = [
    { mimeType: "audio/webm;codecs=opus", ext: "webm" },
    { mimeType: "audio/webm", ext: "webm" },
    { mimeType: "audio/mp4", ext: "m4a" },
    { mimeType: "audio/ogg;codecs=opus", ext: "ogg" }
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: "", ext: "m4a" };
}

function getDateClipsBucket(dateStr) {
  if (!localRecordingsByDate.has(dateStr)) {
    localRecordingsByDate.set(dateStr, { part1: [], part2: [], part3: [] });
  }
  return localRecordingsByDate.get(dateStr);
}

function clearAllLocalRecordings() {
  localRecordingsByDate.forEach((bucket) => {
    ["part1", "part2", "part3"].forEach((sec) => {
      bucket[sec].forEach((clip) => {
        if (clip?.url) URL.revokeObjectURL(clip.url);
      });
    });
  });
  localRecordingsByDate.clear();
  checkedQuestionKeys.clear();
}

function ensureOwnerMatch() {
  const currentId = store.currentStudentId || null;
  if (lastOwnerStudentId !== currentId) {
    clearAllLocalRecordings();
    lastOwnerStudentId = currentId;
  }
}

function stopLocalRecording() {
  clearInterval(activeRecInterval);
  activeRecInterval = null;
  startRecCancelled = true;
  if (activeRecorder && activeRecorder.state !== "inactive") {
    try {
      activeRecorder.requestData();
    } catch {
      // Ignore if unsupported
    }
    try {
      activeRecorder.stop();
    } catch {
      // Ignore already stopped recorder
    }
  } else if (activeStream) {
    activeStream.getTracks().forEach((t) => t.stop());
    activeStream = null;
  }
}

export function stopDailySpeakingTimers() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  timerMode = null;
  timerSecondsLeft = 0;
  stopLocalRecording();
}

function updateTimerDisplay(labelText = "") {
  const display = document.getElementById("ds-timer-display");
  const status = document.getElementById("ds-timer-status");
  if (!display) return;
  display.textContent = formatSeconds(timerSecondsLeft);
  display.classList.toggle("running", Boolean(timerInterval && timerSecondsLeft > 0));
  display.classList.toggle("done", timerMode !== null && timerSecondsLeft === 0);
  if (status && labelText) status.textContent = labelText;
}

function startSpeakingTimer(mode) {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  timerMode = mode;
  timerSecondsLeft = mode === "prep" ? 60 : 120;
  updateTimerDisplay(mode === "prep" ? "Preparation time (1 min)" : "Speaking time (2 min)");

  timerInterval = setInterval(() => {
    timerSecondsLeft -= 1;
    if (timerSecondsLeft <= 0) {
      timerSecondsLeft = 0;
      clearInterval(timerInterval);
      timerInterval = null;
      updateTimerDisplay(mode === "prep" ? "Prep finished — start speaking!" : "Time's up — well done!");
      playBeep();
      notify(mode === "prep" ? "1-minute prep finished!" : "2-minute speaking finished!", "info");
      return;
    }
    updateTimerDisplay();
  }, 1000);
}

// ============================================================
// 5. CONSISTENCY STATS (FIRESTORE METADATA ONLY — NO AUDIO)
// ============================================================
export function getSpeakingStatsSummary() {
  const stats = store.currentStudentProfile?.speakingStats || {};
  const today = getTodayStr();
  const yesterday = getTodayStr(-1);
  const doneToday = stats.lastCompletedDate === today;
  const activeStreak =
    stats.lastCompletedDate && stats.lastCompletedDate >= yesterday ? Number(stats.streak || 0) : 0;
  const todaySections =
    doneToday && stats.todayDate === today && Array.isArray(stats.todaySections)
      ? stats.todaySections
      : [];
  const todayMethod = doneToday && stats.todayDate === today ? stats.todayMethod || "manual" : null;
  const todayClipsCount = doneToday && stats.todayDate === today ? Number(stats.todayClipsCount || 0) : 0;

  return {
    doneToday,
    streak: activeStreak,
    totalCompleted: Number(stats.totalCompleted || 0),
    totalRecordingsCount: Number(stats.totalRecordingsCount || 0),
    lastCompletedDate: stats.lastCompletedDate || null,
    historyDates: Array.isArray(stats.historyDates) ? stats.historyDates : [],
    todaySections,
    todayMethod,
    todayClipsCount
  };
}

export function syncDailySpeakingNavBadge() {
  const badge = document.getElementById("nav-speaking-badge");
  if (!badge) return;
  const { doneToday, todayMethod, todaySections } = getSpeakingStatsSummary();
  if (!doneToday) {
    badge.textContent = "Day";
    badge.classList.remove("pill-badge-done");
  } else if (todayMethod === "recorded" && todaySections.length > 0) {
    badge.textContent = `✓ ${todaySections.length}/3`;
    badge.classList.add("pill-badge-done");
  } else {
    badge.textContent = "✓";
    badge.classList.add("pill-badge-done");
  }
}

async function persistSpeakingStats({ method = "manual", section = null } = {}) {
  if (!store.currentStudentId) return;

  const today = getTodayStr();
  const yesterday = getTodayStr(-1);
  const prev = store.currentStudentProfile?.speakingStats || {};
  const alreadyDoneToday = prev.lastCompletedDate === today;

  const prevHistory = Array.isArray(prev.historyDates) ? prev.historyDates : [];
  const historySet = new Set(prevHistory);
  historySet.add(today);
  const historyDates = Array.from(historySet).sort().slice(-MAX_HISTORY_DATES);

  const prevTodaySections =
    prev.todayDate === today && Array.isArray(prev.todaySections) ? prev.todaySections : [];
  const sectionSet = new Set(prevTodaySections);
  if (section) sectionSet.add(section);
  const todaySections = ["part1", "part2", "part3"].filter((k) => sectionSet.has(k));

  const nextStreak = alreadyDoneToday
    ? Math.max(1, Number(prev.streak || 1))
    : prev.lastCompletedDate === yesterday
      ? Number(prev.streak || 0) + 1
      : 1;

  const nextTotalCompleted = alreadyDoneToday
    ? Math.max(1, Number(prev.totalCompleted || 1))
    : Number(prev.totalCompleted || 0) + 1;

  const nextTodayMethod =
    method === "recorded" || (prev.todayDate === today && prev.todayMethod === "recorded")
      ? "recorded"
      : "manual";

  const nextTodayClipsCount =
    prev.todayDate === today
      ? Number(prev.todayClipsCount || 0) + (method === "recorded" ? 1 : 0)
      : method === "recorded"
        ? 1
        : 0;

    const undoBackup =
    nextTodayMethod === "recorded"
      ? null
      : !alreadyDoneToday
        ? {
            date: today,
            streak: Number(prev.streak || 0),
            lastCompletedDate: prev.lastCompletedDate || null,
            totalCompleted: Number(prev.totalCompleted || 0)
          }
        : prev.undoBackup || null;

  const updatedStats = {
    streak: nextStreak,
    lastCompletedDate: today,
    totalCompleted: nextTotalCompleted,
    historyDates,
    todayDate: today,
    todayMethod: nextTodayMethod,
    todaySections,
    todayClipsCount: nextTodayClipsCount,
    totalRecordingsCount: Number(prev.totalRecordingsCount || 0) + (method === "recorded" ? 1 : 0),
    lastRecordedDate: method === "recorded" ? today : prev.lastRecordedDate || null,
    undoBackup
  };


  store.currentStudentProfile = {
    ...(store.currentStudentProfile || {}),
    speakingStats: updatedStats
  };

  syncDailySpeakingNavBadge();
  updateBannerUI();
  window.dispatchEvent(new Event("speaking-stats-updated"));

  try {
    await setDoc(
      doc(db, "users", store.currentStudentId),
      {
        speakingStats: updatedStats
      },
      { merge: true }
    );

    if (!alreadyDoneToday) {
      notify(
        method === "recorded"
          ? `Recording saved locally & today's speaking logged! Streak: ${nextStreak} day${nextStreak === 1 ? "" : "s"}`
          : `Daily Speaking logged! Streak: ${nextStreak} day${nextStreak === 1 ? "" : "s"}`,
        "success"
      );
    } else if (method === "recorded") {
      notify(`${SECTION_LABELS[section] || "Speaking"} clip ready to play back locally.`, "success");
    }
  } catch (err) {
    console.error("Failed to save speakingStats:", err);
    notify("Updated locally, could not sync consistency stats right now.", "warning");
  }
}

function computeStreakEndingAt(dateStr, historySet) {
  if (!dateStr || !historySet.has(dateStr)) return 0;
  let streak = 0;
  let cursor = dateStr;
  while (historySet.has(cursor)) {
    streak += 1;
    cursor = shiftDateStr(cursor, -1);
  }
  return streak;
}

async function markDailySpeakingDone() {
  const { doneToday } = getSpeakingStatsSummary();
  if (doneToday) {
    notify("Today's speaking set is already logged!", "info");
    return;
  }
  if (!confirm("Mark today's Daily Speaking as completed without recording?\n\nOnly click OK if you already practiced aloud without a microphone.")) {
    return;
  }
  await persistSpeakingStats({ method: "manual" });
}

async function undoDailySpeakingDone() {
  if (!store.currentStudentId) return;
  const today = getTodayStr();
  const prev = store.currentStudentProfile?.speakingStats || {};

  if (prev.lastCompletedDate !== today) return;
  if (prev.todayDate === today && prev.todayMethod === "recorded") {
    notify("Today already has recorded speaking takes and cannot be undone.", "info");
    return;
  }
  if (!confirm("Undo today's completion? Your speaking streak and total days will revert to before today.")) {
    return;
  }

  const historyDates = (Array.isArray(prev.historyDates) ? prev.historyDates : [])
    .filter((d) => d !== today)
    .sort();

  const hasValidBackup = prev.undoBackup && prev.undoBackup.date === today;
  const restoredLastDate = hasValidBackup
    ? prev.undoBackup.lastCompletedDate || null
    : historyDates.length > 0
      ? historyDates[historyDates.length - 1]
      : null;
  const restoredStreak = hasValidBackup
    ? Number(prev.undoBackup.streak || 0)
    : computeStreakEndingAt(restoredLastDate, new Set(historyDates));
  const restoredTotal = hasValidBackup
    ? Math.max(0, Number(prev.undoBackup.totalCompleted || 0))
    : Math.max(0, Number(prev.totalCompleted || 1) - 1);

  const revertedStats = {
    streak: restoredStreak,
    lastCompletedDate: restoredLastDate,
    totalCompleted: restoredTotal,
    historyDates,
    todayDate: null,
    todayMethod: null,
    todaySections: [],
    todayClipsCount: 0,
    totalRecordingsCount: Number(prev.totalRecordingsCount || 0),
    lastRecordedDate: prev.lastRecordedDate || null,
    undoBackup: null
  };

  store.currentStudentProfile = {
    ...(store.currentStudentProfile || {}),
    speakingStats: revertedStats
  };

  syncDailySpeakingNavBadge();
  updateBannerUI();
  window.dispatchEvent(new Event("speaking-stats-updated"));

  try {
    await setDoc(
      doc(db, "users", store.currentStudentId),
      {
        speakingStats: revertedStats
      },
      { merge: true }
    );
    notify("Today's completion undone.", "info");
  } catch (err) {
    console.error("Failed to undo speakingStats:", err);
    notify("Reverted locally, could not sync right now.", "warning");
  }
}


// ============================================================
// 6. LOCAL RECORDER UI & ACTIONS
// ============================================================
function buildSectionRecorderHtml(section) {
  const bucket = getDateClipsBucket(activeDateStr);
  const clips = bucket[section] || [];
  const isRecordingThis = Boolean(activeRecorder && activeRecSection === section && activeRecDateStr === activeDateStr);
  const isRecordingOther = Boolean(activeRecorder && !isRecordingThis);
  const label = SECTION_LABELS[section] || section;
  const elapsedSec = isRecordingThis ? Math.floor((Date.now() - activeRecStartedAt) / 1000) : 0;

  const clipsHtml =
    clips.length === 0
      ? ""
      : `<div class="ds-clips-list">
          ${clips
            .map(
              (clip, idx) => `
              <div class="ds-clip-card">
                <div class="ds-clip-head">
                  <span><strong>Take ${idx + 1}</strong> <span class="muted" style="font-size:12px;">(${escapeHtml(clip.duration)})</span></span>
                  <div style="display:flex;gap:6px;align-items:center;">
                    <a class="btn btn-outline btn-sm" style="padding:3px 9px;font-size:11.5px;" href="${clip.url}" download="speaking-${escapeHtml(activeDateStr)}-${section}-take${idx + 1}.${escapeHtml(clip.ext)}">⬇ Save</a>
                    <button type="button" class="btn btn-outline btn-sm" style="padding:3px 8px;font-size:11.5px;color:var(--danger-text);border-color:var(--danger-border);background:var(--danger-soft);" data-ds-remove-clip="${section}:${idx}">✕</button>
                  </div>
                </div>
                <audio controls playsinline preload="metadata" src="${clip.url}" style="width:100%;height:34px;"></audio>
              </div>`
            )
            .join("")}
        </div>`;

  const statusText = isRecordingThis
    ? `<span class="rec-dot"></span> Recording ${escapeHtml(label)}... <strong id="ds-rec-timer-${section}">${formatSeconds(elapsedSec)}</strong>`
    : clips.length > 0
      ? `${clips.length} local take${clips.length === 1 ? "" : "s"} ready — play back below`
      : `Record ${escapeHtml(label)} to listen back (stays on this device)`;

  const canAddMore = clips.length < MAX_LOCAL_TAKES_PER_SECTION;
  const isToday = activeDateStr === getTodayStr();
  const privacyHint = isToday
    ? "Private playback — not uploaded to your teacher. Only your daily consistency is logged."
    : "Preview date — local playback only, does not change today's streak.";

  return `
    <div class="ds-recorder">
      <div class="ds-rec-head">
        <div>
          <div class="ds-rec-status">${statusText}</div>
          <div class="ds-rec-hint">${privacyHint}</div>
        </div>
        <div class="ds-rec-controls">
          ${
            isRecordingThis
              ? `<button type="button" class="btn btn-outline btn-sm" style="color:var(--danger-text);border-color:var(--danger-border);background:var(--danger-soft);" data-ds-rec-stop="${section}">⏹ Stop</button>`
              : clips.length === 0
                ? `<button type="button" class="btn btn-primary btn-sm" data-ds-rec-start="${section}" data-replace="false" ${isRecordingOther ? "disabled" : ""}>🔴 Record ${escapeHtml(label)}</button>`
                : `
                  <button type="button" class="btn btn-outline btn-sm" data-ds-rec-start="${section}" data-replace="true" ${isRecordingOther ? "disabled" : ""}>↻ Re-record Last</button>
                  ${
                    canAddMore
                      ? `<button type="button" class="btn btn-outline btn-sm" style="color:var(--primary);border-color:var(--primary-border);" data-ds-rec-start="${section}" data-replace="false" ${isRecordingOther ? "disabled" : ""}>➕ Add Take</button>`
                      : ""
                  }
                `
          }
        </div>
      </div>
      ${clipsHtml}
    </div>
  `;
}

function refreshAllRecorderContainers() {
  ["part1", "part2", "part3"].forEach((sec) => {
    const el = document.getElementById(`ds-recorder-${sec}`);
    if (el) el.innerHTML = buildSectionRecorderHtml(sec);
  });
}

async function startLocalRecording(section, replaceLast = false) {
  if (activeRecorder) {
    notify("Stop the current recording before starting another one.", "warning");
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
    notify("Audio recording is not supported in this browser.", "error");
    return;
  }

  const bucket = getDateClipsBucket(activeDateStr);
  if (!replaceLast && bucket[section].length >= MAX_LOCAL_TAKES_PER_SECTION) {
    notify(`Maximum ${MAX_LOCAL_TAKES_PER_SECTION} takes per section. Remove or re-record one.`, "warning");
    return;
  }

  if (isStartingRec) return;
  isStartingRec = true;
  startRecCancelled = false;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    // Wait for the start sound to finish so it is not part of the recording
    await playSound("recordStart");
    if (startRecCancelled) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    const format = getSupportedAudioFormat();
    const recDate = activeDateStr;

    activeStream = stream;
    activeRecChunks = [];
    activeRecSection = section;
    activeRecDateStr = recDate;
    activeRecReplaceLast = replaceLast;
    activeRecStartedAt = Date.now();

    const recorder = format.mimeType
      ? new MediaRecorder(stream, { mimeType: format.mimeType })
      : new MediaRecorder(stream);
    activeRecorder = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) activeRecChunks.push(e.data);
    };

    recorder.onstop = async () => {
      clearInterval(activeRecInterval);
      activeRecInterval = null;
      const elapsedSec = Math.max(0, Math.floor((Date.now() - activeRecStartedAt) / 1000));
      const actualMime = recorder.mimeType || format.mimeType || "audio/mp4";
      const ext =
        actualMime.includes("mp4") || actualMime.includes("aac")
          ? "m4a"
          : actualMime.includes("ogg")
            ? "ogg"
            : "webm";

      if (activeStream) {
        activeStream.getTracks().forEach((t) => t.stop());
        activeStream = null;
      }

      setSoundsRecording(false);

      const blob = new Blob(activeRecChunks, { type: actualMime });
      const finishedSection = activeRecSection;
      const finishedDate = activeRecDateStr;
      const shouldReplace = activeRecReplaceLast;

      activeRecorder = null;
      activeRecChunks = [];
      activeRecSection = null;
      activeRecDateStr = null;
      activeRecReplaceLast = false;

      if (blob.size < 500) {
        notify("Recording captured no audio. Check your microphone and try again.", "error");
        refreshAllRecorderContainers();
        return;
      }

      playSound("recordStop");
      const url = URL.createObjectURL(blob);
      const clip = { blob, url, duration: formatSeconds(elapsedSec), ext };
      const targetBucket = getDateClipsBucket(finishedDate);

      if (shouldReplace && targetBucket[finishedSection].length > 0) {
        const old = targetBucket[finishedSection][targetBucket[finishedSection].length - 1];
        if (old?.url) URL.revokeObjectURL(old.url);
        targetBucket[finishedSection][targetBucket[finishedSection].length - 1] = clip;
      } else {
        targetBucket[finishedSection].push(clip);
      }

      refreshAllRecorderContainers();

      // Log consistency metadata only (NO audio upload) when recording today's set
      if (finishedDate === getTodayStr()) {
        await persistSpeakingStats({ method: "recorded", section: finishedSection });
      }
    };

    recorder.start(1000);
    setSoundsRecording(true);
    refreshAllRecorderContainers();

    activeRecInterval = setInterval(() => {
      const timerEl = document.getElementById(`ds-rec-timer-${section}`);
      if (timerEl) {
        timerEl.textContent = formatSeconds((Date.now() - activeRecStartedAt) / 1000);
      }
    }, 500);
  } catch {
    activeRecorder = null;
    if (activeStream) {
      activeStream.getTracks().forEach((t) => t.stop());
      activeStream = null;
    }
    notify("Microphone access denied. Allow mic permission in browser settings.", "error");
    refreshAllRecorderContainers();
  } finally {
    isStartingRec = false;
  }
}

function removeLocalClip(section, idx) {
  const bucket = getDateClipsBucket(activeDateStr);
  const [removed] = bucket[section].splice(idx, 1);
  if (removed?.url) URL.revokeObjectURL(removed.url);
  refreshAllRecorderContainers();
}

function formatReadableDate(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC"
  });
}

function updateBannerUI() {
  const metaWrap = document.getElementById("ds-banner-meta");
  const doneBtn = document.getElementById("ds-mark-done-btn");
  if (!metaWrap) return;

  const isToday = activeDateStr === getTodayStr();
  const set = getDailySpeakingSet(activeDateStr);
  const stats = getSpeakingStatsSummary();
  const streakLabel = `${stats.streak} day${stats.streak === 1 ? "" : "s"}`;

  let statusChip = "";
  if (stats.doneToday) {
    if (stats.todayMethod === "recorded" && stats.todaySections.length > 0) {
      statusChip = `<span class="badge badge-green">🎙 Logged Today (${stats.todaySections.length}/3 parts)</span>`;
    } else {
      statusChip = `<span class="badge badge-green">✓ Logged Today</span>`;
    }
  }

  metaWrap.innerHTML = `
    <span class="badge badge-blue">Cycle Day ${set.dayNumber} / ${PART2_PART3_SETS.length}</span>
    <span class="badge ${isToday ? "badge-green" : "badge-gray"}">${isToday ? "Today's Set" : "Preview / Archive"}</span>
    <span class="badge badge-yellow">🔥 ${streakLabel}</span>
    ${statusChip}
    ${stats.totalCompleted > 0 ? `<span class="role-pill">${stats.totalCompleted} day${stats.totalCompleted === 1 ? "" : "s"} total</span>` : ""}
  `;

  if (doneBtn) {
    doneBtn.disabled = stats.doneToday;
    doneBtn.className = `btn ${stats.doneToday ? "btn-outline" : "btn-primary"} btn-sm`;
    doneBtn.textContent = stats.doneToday ? "Completed Today ✓" : "Mark Practiced";
  }

  let undoBtn = document.getElementById("ds-undo-done-btn");
  const canUndo = stats.doneToday && stats.todayMethod !== "recorded";
  if (canUndo && doneBtn?.parentElement) {
    if (!undoBtn) {
      undoBtn = document.createElement("button");
      undoBtn.type = "button";
      undoBtn.id = "ds-undo-done-btn";
      undoBtn.className = "btn btn-outline btn-sm";
      undoBtn.style.cssText = "color:var(--danger-text);border-color:var(--danger-border);background:var(--danger-soft);";
      undoBtn.textContent = "Undo Today";
      doneBtn.insertAdjacentElement("afterend", undoBtn);
    }
  } else if (undoBtn) {
    undoBtn.remove();
  }
}


// ============================================================
// 7. PAGE RENDERER
// ============================================================
export function renderDailySpeakingPage(dateOverride = null) {
  const root = document.getElementById("daily-speaking-root");
  if (!root) return;

  ensureOwnerMatch();
  if (dateOverride) activeDateStr = dateOverride;

  const todayStr = getTodayStr();
  const isToday = activeDateStr === todayStr;
  const set = getDailySpeakingSet(activeDateStr);
  syncDailySpeakingNavBadge();

  let qCounter = 0;
  const part1Html = set.part1Topics
    .map(
      (group) => `
      <div class="ds-topic-card">
        <div class="ds-topic-title">
          <span>${escapeHtml(group.topic)}</span>
          <span class="badge badge-gray">4 Qs</span>
        </div>
        <ul class="ds-question-list">
          ${group.questions
            .map((q) => {
              qCounter += 1;
              const qKey = `${activeDateStr}_p1_${qCounter}`;
              const isChecked = checkedQuestionKeys.has(qKey);
              return `
                <li class="ds-question-item" data-ds-check="${escapeHtml(qKey)}" style="cursor:pointer;${isChecked ? "background:var(--success-soft);border-color:var(--success-border);" : ""}">
                  <span class="ds-q-num" style="${isChecked ? "background:#dcfce7;color:var(--success-text);" : ""}">${isChecked ? "✓" : qCounter}</span>
                  <span>${escapeHtml(q)}</span>
                </li>`;
            })
            .join("")}
        </ul>
      </div>`
    )
    .join("");

  const part3Html = set.part3
    .map((q, idx) => {
      const qKey = `${activeDateStr}_p3_${idx + 1}`;
      const isChecked = checkedQuestionKeys.has(qKey);
      return `
        <li class="ds-question-item" data-ds-check="${escapeHtml(qKey)}" style="cursor:pointer;${isChecked ? "background:var(--success-soft);border-color:var(--success-border);" : ""}">
          <span class="ds-q-num" style="${isChecked ? "background:#dcfce7;color:var(--success-text);" : ""}">${isChecked ? "✓" : idx + 1}</span>
          <span>${escapeHtml(q)}</span>
        </li>`;
    })
    .join("");

  root.innerHTML = `
    <div class="ds-banner">
      <div>
        <div id="ds-banner-meta" class="ds-banner-meta"></div>
        <h2 style="margin-top:8px;margin-bottom:2px;">${escapeHtml(formatReadableDate(activeDateStr))}</h2>
        <p class="muted" style="margin-bottom:0;">Record locally to review your fluency — audio stays on your device, and your daily consistency is tracked automatically.</p>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-outline btn-sm" id="ds-prev-day">← Prev</button>
        <button type="button" class="btn btn-outline btn-sm" id="ds-today-btn" ${isToday ? "disabled" : ""}>Today</button>
        <button type="button" class="btn btn-outline btn-sm" id="ds-next-day">Next →</button>
        <button type="button" class="btn btn-primary btn-sm" id="ds-mark-done-btn">Mark Practiced (No Mic)</button>
      </div>
    </div>

    <div class="card" style="margin-bottom:20px;">
      <div class="card-header-flex" style="margin-bottom:14px;">
        <div>
          <h3 style="margin-bottom:2px;">Part 1 — Introduction & Interview (12 Questions)</h3>
          <p class="muted" style="margin-bottom:0;">3 topics × 4 questions. Click any question after answering it aloud to check it off.</p>
        </div>
        <span class="badge badge-blue">~4–5 mins</span>
      </div>
      <div class="ds-grid">${part1Html}</div>
      <div id="ds-recorder-part1">${buildSectionRecorderHtml("part1")}</div>
    </div>

    <div class="grid-2col-equal">
      <div class="card">
        <div class="card-header-flex" style="margin-bottom:14px;">
          <div>
            <h3 style="margin-bottom:2px;">Part 2 — Cue Card</h3>
            <p class="muted" style="margin-bottom:0;">Theme: <strong>${escapeHtml(set.theme)}</strong></p>
          </div>
          <span class="badge badge-blue">1 min prep • 2 min talk</span>
        </div>

        <div class="ds-cue-card">
          <span class="field-label">INDIVIDUAL LONG TURN</span>
          <div class="ds-cue-prompt">${escapeHtml(set.cueCard.prompt)}</div>
          <p style="font-size:13px;font-weight:600;color:var(--text-secondary);margin-bottom:6px;">You should say:</p>
          <ul class="ds-cue-bullets">
            ${set.cueCard.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}
          </ul>
          <p class="muted" style="font-size:12.5px;margin-top:10px;margin-bottom:0;">Tip: Spend 1 minute noting keywords only, then speak continuously for the full 2 minutes.</p>

          <div class="ds-timer-panel">
            <div>
              <div id="ds-timer-display" class="ds-timer-display">00:00</div>
              <div id="ds-timer-status" class="muted" style="font-size:12px;margin-bottom:0;">Ready for Part 2 timing</div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-outline btn-sm" id="ds-start-prep">⏱ 1:00 Prep</button>
              <button type="button" class="btn btn-primary btn-sm" id="ds-start-speak">🎙 2:00 Speak</button>
              <button type="button" class="btn btn-outline btn-sm" id="ds-reset-timer">Reset</button>
            </div>
          </div>
        </div>

        <div id="ds-recorder-part2">${buildSectionRecorderHtml("part2")}</div>
      </div>

      <div class="card">
        <div class="card-header-flex" style="margin-bottom:14px;">
          <div>
            <h3 style="margin-bottom:2px;">Part 3 — Follow-up Discussion (8 Questions)</h3>
            <p class="muted" style="margin-bottom:0;">Give developed, balanced answers (point → reason → example) connected to <strong>${escapeHtml(set.theme)}</strong>.</p>
          </div>
          <span class="badge badge-blue">~5–7 mins</span>
        </div>
        <ul class="ds-question-list">${part3Html}</ul>
        <div id="ds-recorder-part3">${buildSectionRecorderHtml("part3")}</div>
      </div>
    </div>
  `;

  updateBannerUI();

  if (!root.dataset.dsBound) {
    root.dataset.dsBound = "true";
    root.addEventListener("click", (e) => {
      const startRecBtn = e.target.closest("[data-ds-rec-start]");
      if (startRecBtn) {
        startLocalRecording(startRecBtn.dataset.dsRecStart, startRecBtn.dataset.replace === "true");
        return;
      }

      const stopRecBtn = e.target.closest("[data-ds-rec-stop]");
      if (stopRecBtn) {
        stopLocalRecording();
        return;
      }

      const remClipBtn = e.target.closest("[data-ds-remove-clip]");
      if (remClipBtn) {
        const [sec, idxStr] = remClipBtn.dataset.dsRemoveClip.split(":");
        removeLocalClip(sec, Number(idxStr));
        return;
      }

      const checkEl = e.target.closest("[data-ds-check]");
      if (checkEl) {
        const key = checkEl.dataset.dsCheck;
        if (checkedQuestionKeys.has(key)) checkedQuestionKeys.delete(key);
        else checkedQuestionKeys.add(key);
        const isChecked = checkedQuestionKeys.has(key);
        checkEl.style.background = isChecked ? "var(--success-soft)" : "";
        checkEl.style.borderColor = isChecked ? "var(--success-border)" : "";
        const numEl = checkEl.querySelector(".ds-q-num");
        if (numEl) {
          if (isChecked) {
            numEl.dataset.origNum = numEl.dataset.origNum || numEl.textContent;
            numEl.textContent = "✓";
            numEl.style.background = "#dcfce7";
            numEl.style.color = "var(--success-text)";
          } else {
            if (numEl.dataset.origNum) numEl.textContent = numEl.dataset.origNum;
            numEl.style.background = "";
            numEl.style.color = "";
          }
        }
        return;
      }

      if (e.target.closest("#ds-prev-day")) {
        stopDailySpeakingTimers();
        renderDailySpeakingPage(shiftDateStr(activeDateStr, -1));
      } else if (e.target.closest("#ds-next-day")) {
        stopDailySpeakingTimers();
        renderDailySpeakingPage(shiftDateStr(activeDateStr, 1));
      } else if (e.target.closest("#ds-today-btn")) {
        stopDailySpeakingTimers();
        renderDailySpeakingPage(getTodayStr());
      } else if (e.target.closest("#ds-mark-done-btn")) {
        markDailySpeakingDone();
      } else if (e.target.closest("#ds-undo-done-btn")) {
        undoDailySpeakingDone();
      } else if (e.target.closest("#ds-start-prep")) {

        startSpeakingTimer("prep");
      } else if (e.target.closest("#ds-start-speak")) {
        startSpeakingTimer("speak");
      } else if (e.target.closest("#ds-reset-timer")) {
        if (timerInterval) {
          clearInterval(timerInterval);
          timerInterval = null;
        }
        timerMode = null;
        timerSecondsLeft = 0;
        updateTimerDisplay("Ready for Part 2 timing");
      }
    });
  }
}

