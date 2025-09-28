# -*- coding: utf-8 -*-

from newsapi import NewsApiClient
from bs4 import BeautifulSoup
import json, xml
import requests
import html
import re 
import xml.etree.ElementTree 
import itertools
import os, tempfile, gcsfs
import newspaper
import pathlib
from textblob import TextBlob # Added for sentiment analysis
import yfinance as yf # Added for stock price data
from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer # Added for VADER sentiment analysis
import spacy # Added for Named Entity Recognition
from collections import Counter # Added for word frequency counting
abspath = pathlib.Path(__file__).parent.resolve()

# Initialize VADER sentiment analyzer
analyzer = SentimentIntensityAnalyzer()

# Initialize spaCy English model for NER
nlp = spacy.load("en_core_web_sm")
stop_words = nlp.Defaults.stop_words # Get spaCy's default stop words

# Writing data to GCP bucket
def writeDataToCloud(company, news_list):
    # Initializing GCSFS 
    project_name = os.environ.get('GOOGLE_CLOUD_PROJECT_NAME', 'your-google-project-name')
    credentials = os.environ.get('GOOGLE_APPLICATION_CREDENTIALS', os.path.join(abspath,"your-google-project-name-credentials.json"))
    # credentials = "big-data-final-project-347804-0935c4105776.json"
    FS = gcsfs.GCSFileSystem(project=project_name, token=credentials)
    try:
        # Write to temp file
        temp = tempfile.NamedTemporaryFile(delete=False,mode='w',suffix='.txt') 
        with open(temp.name, "w", encoding="utf-8") as output:
            output.write(str((news_list)))
        # Upload to GCP bucket
        FS.upload(temp.name, f'stock_news/{company}.txt')
        temp.close()
        os.unlink(temp.name)
        # returning the url for the location
        return FS.url(f'stock_news/{company}.txt').replace('googleapis','cloud.google')
    except Exception as e:
        raise Exception(f'Output Error: Error writing data to Google Cloud Bucket {e}')
  
# De-contracting english phrases
def decontracted(phrase):
    # specific
    phrase = re.sub(r"won\'t", "will not", phrase)
    phrase = re.sub(r"can\'t", "can not", phrase)
    # general
    phrase = re.sub(r"n\'t", " not", phrase)
    phrase = re.sub(r"\'re", " are", phrase)
    phrase = re.sub(r"\'s", " is", phrase)
    phrase = re.sub(r"\'d", " would", phrase)
    phrase = re.sub(r"\'ll", " will", phrase)
    phrase = re.sub(r"\'t", " not", phrase)
    phrase = re.sub(r"\'ve", " have", phrase)
    phrase = re.sub(r"\'m", " am", phrase)
    return str(phrase)

def get_word_frequencies(articles, company_name):
    all_text = " ".join([article['title'] + " " + article['description'] + " " + article['content'] for article in articles])
    doc = nlp(all_text)
    
    # Filter out stop words, punctuation, and entities that are just the company name
    words = [
        token.text.lower()
        for token in doc
        if not token.is_stop and not token.is_punct and token.text.strip() != '' and token.text.lower() != company_name.lower()
    ]
    
    word_freq = Counter(words)
    # Return top N words for the word cloud
    return word_freq.most_common(50)

def get_key_entities(text, company_name):
    doc = nlp(text)
    entities = []
    for ent in doc.ents:
        # Filter out entities that are just the company name itself, or common irrelevant types
        if ent.text.lower() != company_name.lower() and ent.label_ not in ["CARDINAL", "ORDINAL", "QUANTITY", "DATE", "TIME", "MONEY", "PERCENT"]:
            entities.append(ent.text)
    return list(set(entities)) # Return unique entities

def clean_text(text):
    #Clean the html tags 
    text = html.unescape(text)
    
    # remove hyperlinks
    text = re.sub(r'https?:\/\/.\S+', "", text)
    
    # remove hashtags
    # only removing the hash # sign from the word
    text = re.sub(r'#', '', text)
    text = re.sub(r'\"', '', text)
    text = re.sub(r'’','\'',text)
    text = re.sub(r'”','',text)
    text = re.sub(r'“','',text)
    
    # remove old style retweet text "RT"
    text = re.sub(r'^RT[\s]+', '', text)
    
    #One letter in a word should not be present more than twice in continuation
    text = ''.join(''.join(s)[:2] for _, s in itertools.groupby(text))
    
    return decontracted(text)
    
# Remove tags (https://stackoverflow.com/questions/19369901/python-element-tree-extract-text-from-element-stripping-tags)
# def remove_tags(text):
#     return ''.join(xml.etree.ElementTree.fromstring(text).itertext())

def remove_tags(text):
    try:
        output = ''.join(xml.etree.ElementTree.fromstring(text).itertext())
    except Exception:
        output = text
    return output

def get_sentiment(text):
    """
    Analyzes the sentiment of a piece of text using VADER.
    Returns a dictionary with compound, positive, negative, and neutral scores.
    """
    vs = analyzer.polarity_scores(text)
    return {
        'compound': vs['compound'],
        'pos': vs['pos'],
        'neu': vs['neu'],
        'neg': vs['neg']
    }

def get_historical_stock_data(ticker, period="1mo"):
    """
    Fetches historical stock price data for a given ticker.
    Returns a pandas DataFrame.
    """
    stock = yf.Ticker(ticker)
    hist_data = stock.history(period=period)
    return hist_data

def basicScrapper(url):
    try:
        article = newspaper.Article(url=url, language='en')
        article.download()
        article.parse()
    except Exception as e:
        print(f'Error in Basic Scrapper using NewsPaper3K: {e}')
        return ''
    return str(article.text)

# Function to scrape news
def getNews(company, api_key, writeCloud=False, proxies=''):
    
    
    # Generate an API key from https://newsapi.org/register
    # apikey1= os.environ.get('NEWS_API_KEY_1', '2fsdfsdfs')
    # apikey2= os.environ.get('NEWS_API_KEY_2', 'acfsdfsdf7e29da5')
    # apikey3 = os.environ.get('NEWS_API_KEY_3', '6c0efa820dsfsdf04741')
    # apikey4 = os.environ.get('NEWS_API_KEY_4', '95ac58sfsdee319420128')
    # apikey5 = os.environ.get('NEWS_API_KEY_5', '1fb7eb97asdfs20ff3')
    
    keys = [api_key] # Use the provided api_key directly
    for i in range(len(keys)):
        try:
            key = keys[i]
            print(f'Trying API Key {i+1} for NewsAPI request: {key}')
            newsapi = NewsApiClient(api_key = key)
            news = newsapi.get_top_headlines(category='business', language='en')
            break
        except Exception as e:
            if not e.args[0]['code'] == 'rateLimited':
                raise Exception(f'NewsAPI Error!! {e}')
            



    # Remove whitespaces from parameter
    company = company.strip()
    # Setting keywords for query
    queries = ['Stock', 'Investors', 'Profits', 'Finances', 'Performance', '']
    # Output objects
    output_obj = []
    titles = []
    # Get top headlines for each subquery of the company
    print('Started Top Business Headlines Srapping!')
    for query in queries:
        news = newsapi.get_top_headlines(q=(company+' '+query).strip(), category='business', language='en')
        # Get unique articles, limit to 10 articles
    
    
        for article in news['articles']:
            if article['title'] not in titles and company.lower() in article['title'].lower():
                # Delete unused keys
                del article['source'], article['author'], article['urlToImage']
                if len(titles) == 10:
                    break
                article['content'] = getFullArticleContent(company=company, url = article['url'], pre_content = article['content'], proxies=proxies)
                # Store full VADER sentiment scores
                article['sentiment_scores'] = get_sentiment(article['content'])
                article['sentiment_score'] = article['sentiment_scores']['compound'] # Keep compound for average calculation
                # Get key entities
                article['key_entities'] = get_key_entities(article['content'], company)
                # ONLY append articles to output object if article content and description are not empty
                if len(article['content'])!= 0 and len(article['description'])!= 0:
                    output_obj.append(article)
                    titles.append(article['title'])
    
    # If headlines <10 -> Get all news articles with the company name as keyword
    if not len(titles) == 10:
        print('Started Full News Srapping!')
        news = newsapi.get_everything(q=(company).strip(), language='en')
        for article in news['articles']:
            if article['title'] not in titles and company.lower() in article['title'].lower():
                del article['source'], article['author'], article['urlToImage']
                if len(titles) == 10:
                    break
                article['content'] = getFullArticleContent(company=company, url = article['url'], pre_content = article['content'], proxies=proxies)
                # Store full VADER sentiment scores
                article['sentiment_scores'] = get_sentiment(article['content'])
                article['sentiment_score'] = article['sentiment_scores']['compound'] # Keep compound for average calculation
                # Get key entities
                article['key_entities'] = get_key_entities(article['content'], company)
                if len(article['content'])!= 0 and len(article['description'])!= 0:
                    output_obj.append(article)
                    titles.append(article['title'])
    
    # If total news are still < 10 -> Get all news with out getting custom full content.
    if not len(titles) == 10:
        print('Started Basic Srapping!')
        for article in news['articles']:
            if len(titles) == 10:
                break
            if article['title'] not in titles and company.lower() in article['title'].lower():
                content = basicScrapper(article['url'])
                if len(content) == 0:
                    article['content'] = clean_text(remove_tags(article['content'].split('… [')[0]))
                else:
                    article['content'] = content
                # Store full VADER sentiment scores
                article['sentiment_scores'] = get_sentiment(article['content'])
                article['sentiment_score'] = article['sentiment_scores']['compound'] # Keep compound for average calculation
                # Get key entities
                article['key_entities'] = get_key_entities(article['content'], company)
                # article['content'] = clean_text(article['content'].split('… [')[0])
                if len(article['content'])!= 0 and len(article['description'])!= 0:
                    output_obj.append(article)
                    titles.append(article['title'])
            
    # Summary
    #try:
    #    # For all articles, concatenate title, description, content into one, use as input for summarization API
    #    for article in output_obj:
    #        #response = requests.post("https://amazonaws.com/dev/summary", json = article)
    #        #if response.status_code == 200:
    #        #    if not 'news_summary' in response.json().keys():
    #        #        raise Exception(f"Error in Summarization {response.json()}")
    #        #    article['summary'] = response.json()['news_summary']
    #        #else:
    #        #    raise Exception(f"Lambda Function Error. Not a 200 status code response!: {response.json()}")
    #except Exception as e:
    #    #raise Exception(f"Error in Summarization {e}")
    print("Skipping summarization: AWS Lambda functions not accessible or configured.")
    
    # Sentiment
    #try:
    #    # For all articles, concatenate title, description, content into one, use as input for summarization API
    #    for article in output_obj:
    #        if 'summary' in article: # Only proceed if summarization was successful
    #            article['content'] = article['title']+' '+article['description']+' '+article['summary']
    #        else: # If no summary, use original content for sentiment analysis
    #            article['content'] = article['title']+' '+article['description']+' '+''.join(article['content'].split(' ')[0:10]) # Use a truncated version of content if no summary
    #        #response = requests.post("https://n9h06pjw6f.amazonaws.com/dev/sentiment", json = article)
    #        #if response.status_code == 200:
    #        #    if not 'sentiment' in response.json().keys():
    #        #        raise Exception(f"Error in Sentiment Analysis {response.json()}")
    #        #    article['sentiment'] = response.json()['sentiment']
    #        #else:
    #        #    raise Exception(f"Lambda Function Error. Not a 200 status code response!: {response.json()}")
    #except Exception as e:
    #    #raise Exception(f"Error in Sentiment Analysis {e}")
    print("Skipping sentiment analysis: AWS Lambda functions not accessible or configured.")
    
    #if writeCloud:
    #    url = writeDataToCloud(company, output_obj)
    #    return url
    return titles, output_obj


def getFullArticleContent(company, url, pre_content='', proxies=''):
    if not pre_content:
        pre_content=''
    content = ''
    # Request
    try:
        response = requests.get(url, proxies=proxies)
    except Exception:
        print(f'URL not reachable: {url}')
        return ''
    # Successful request
    if response.status_code == 200:
        # Fetch content from website
        body = response.content
        # BeautifulSoup object creation
        soup1 = BeautifulSoup(body, 'html.parser')
        # Get all the script type contents from the html code of the article main page (This is the design for EconomicTimes)
        news = soup1.find_all('script')
        
        for article in news:
            try:
                if article.has_attr('type'):
                    # The article is stored in json format
                    if 'json' in article['type']:
                        obj = json.loads(article.contents[0])
                        #NewsArticle is the @type key's value in the json
                        if '@type' in obj.keys():
                            if obj['@type'] ==  'NewsArticle':
                                # articleBody is the key for the article in the json
                                content+=' '+ str(obj["articleBody"])
            except Exception:
                pass
            
        # This is for the format how US blogs write their articles in div class
        news_div = soup1.find_all('div')
        for div in news_div:
            try:
                paras = div.find_all('p')
                for para in paras:
                    data = str(remove_tags(str(para)))
                    # Check if article content is unique
                    if company.lower() in data.lower() and data.lower() not in content.lower():
                        content+=' '+data
            except Exception:
                pass
            
        # If content is empty     
        if len(content) == 0:
            # This is for the format how US blogs write their articles in div class
            news_div = soup1.find_all('div', class_='article-text')
            for article in news_div:
                try:
                    #removing all html tags from the content
                    content+=' '+ str(remove_tags(str(article)))
                except Exception:
                    pass
            
            # This is for the format how US blogs write their articles in div class
            news_div = soup1.find_all('div', class_='article-content')
            for article in news_div:
                try:
                    paragraphs = article.find_all('p')
                    for para in paragraphs:
                    #removing all html tags from the content
                        content+=' '+ str(remove_tags(str(para)))
                except Exception:
                    pass
            
            # This is for the format how US blogs write their articles in div class
            news_div = soup1.find_all('div', class_='entry-content clearfix')
            for article in news_div:
                try:
                    paragraphs = article.find_all('p')
                    for para in paragraphs:
                    #removing all html tags from the content
                        content+=' '+ str(remove_tags(str(para)))
                except Exception:
                    pass
    else:
        content= '' 
    if len(content) == 0:
        content = ''
    
    return clean_text(content)

# getNews for all companies on a daily basis
def getAllNews(api_key):
    companies = ['Apple','Microsoft','Amazon','Walmart','Alphabet','Meta','Tesla','NVIDIA','Pfizer','Netflix','ITC']
    urls = []
    #api_key = os.environ.get('NEWS_API_KEY_1')
    if not api_key:
        raise ValueError("NEWS_API_KEY_1 environment variable not set.")
    for company in companies:
        try:
            titles, output_obj = getNews(company=company, api_key=api_key, writeCloud=False)
            
        except Exception as e:
            if 'rateLimited' in str(e):
                titles, output_obj = getNews(company=company, api_key=api_key, writeCloud=False)
            else:
                raise Exception(f'Error in {company} Company due to Error: {e}')
            
        print(titles)
        # urls.append(url)
        
    return urls

def run_analysis_for_company(company, api_key):
    ticker = company_tickers.get(company)
    if not ticker:
        print(f"No ticker found for {company}. Skipping.")
        return {"error": f"No ticker found for {company}"}

    # 1. Get news and sentiment scores
    try:
        titles, output_obj = getNews(company=company, api_key=api_key, writeCloud=False)
        #print(f"Found {len(output_obj)} articles for {company}.")
        #for article in output_obj:
        #    print(f"  Title: {article['title']}")
        #    print(f"  Description: {article['description']}")
        #    print(f"  URL: {article['url']}")
        #    print(f"  Sentiment Score: {article['sentiment_score']:.2f}")
        #    print("---")
    except Exception as e:
        print(f"Error getting news for {company}: {e}")
        return {"error": f"Error getting news for {company}: {e}"}

    if not output_obj:
        print(f"No articles with content and description for {company}. Skipping sentiment analysis.")
        return {"error": f"No articles with content and description for {company}"}

    # Calculate daily average sentiment (simplified for now, ideally group by actual date of article)
    # For now, we'll just take the average of all scraped articles
    total_sentiment = sum(article.get('sentiment_score', 0) for article in output_obj)
    average_sentiment = total_sentiment / len(output_obj) if output_obj else 0
    #print(f"Average sentiment for {company}: {average_sentiment:.2f}")

    # 2. Get historical stock price data
    try:
        stock_data = get_historical_stock_data(ticker, period="1mo")
        #print(f"Fetched stock data for {ticker} (last 1 month).")
        # print(stock_data.head())
    except Exception as e:
        print(f"Error fetching stock data for {ticker}: {e}")
        return {"error": f"Error fetching stock data for {ticker}: {e}"}
    
    # 3. Determine Price Direction and Create a Simple "Signal"
    signal = "Neutral / Hold 🟡"
    most_recent_price_change = 0
    if not stock_data.empty:
        stock_data['Price_Change'] = stock_data['Close'].diff().apply(lambda x: 1 if x > 0 else (-1 if x < 0 else 0))
        # Get the most recent price change to compare with sentiment
        most_recent_price_change = stock_data['Price_Change'].iloc[-1]
        # Explicitly convert to Python int to avoid JSON serialization errors
        most_recent_price_change = int(most_recent_price_change)
        #print(f"Most recent daily price change for {ticker}: {most_recent_price_change}")

        # Convert DataFrame index (Date) to a column and format it as YYYY-MM-DD
        stock_data = stock_data.reset_index()
        stock_data['Date'] = stock_data['Date'].dt.strftime('%Y-%m-%d')

        # Simple signal logic (adjust thresholds as needed)
        if average_sentiment > 0.2:
            signal = "Potential Upward Trend (BUY 🟢)"
        elif average_sentiment < -0.2:
            signal = "Potential Downward Trend (SELL 🔴)"
        
        #print(f"Market Signal for {company}: {signal}")

    else:
        print(f"No historical stock data available for {ticker}.")
    
    # Calculate daily average sentiment for the last month (for charting)
    daily_sentiments = {}
    for article in output_obj:
        # Assuming article['publishedAt'] is in ISO format
        article_date = article['publishedAt'].split('T')[0] 
        if article_date not in daily_sentiments:
            daily_sentiments[article_date] = []
        daily_sentiments[article_date].append(article['sentiment_scores']['compound'])
    
    # Compute average sentiment per day
    average_daily_sentiments = {
        date: sum(scores) / len(scores)
        for date, scores in daily_sentiments.items()
    }

    return {
        "company": company,
        "ticker": ticker,
        "news_articles": output_obj,
        "average_sentiment": average_sentiment,
        "most_recent_price_change": most_recent_price_change,
        "market_signal": signal,
        "stock_data": stock_data.astype(object).to_dict(orient='records'), # Convert DataFrame to list of dicts for JSON, ensuring int64 is handled
        "historical_sentiments": average_daily_sentiments,
        "word_frequencies": get_word_frequencies(output_obj, company)
    }

company_tickers = {
    'Apple': 'AAPL',
    'Microsoft': 'MSFT',
    'Amazon': 'AMZN',
    'Walmart': 'WMT',
    'Alphabet': 'GOOGL',
    'Meta': 'META',
    'Tesla': 'TSLA',
    'NVIDIA': 'NVDA',
    'Pfizer': 'PFE',
    'Netflix': 'NFLX'
}

if __name__=='__main__':
    # Generate an API key from https://newsapi.org/register
    api_key = os.environ.get('NEWS_API_KEY_1')
    if not api_key:
        raise ValueError("NEWS_API_KEY_1 environment variable not set.")
    # companies = ['Apple','Microsoft','Amazon','Walmart','Alphabet','Meta','Tesla','NVIDIA','Pfizer','Netflix']
    companies_to_analyze = ['Apple'] # Focusing on Apple for initial testing

    for company in companies_to_analyze:
        print(f"\n--- Analyzing {company} ---")
        results = run_analysis_for_company(company, api_key)
        if "error" in results:
            print(f"Error during analysis: {results['error']}")
        else:
            print(f"Found {len(results['news_articles'])} articles for {results['company']}.")
            for article in results['news_articles']:
                print(f"  Title: {article['title']}")
                print(f"  Description: {article['description']}")
                print(f"  URL: {article['url']}")
                print(f"  Sentiment Score: {article['sentiment_score']:.2f}")
                print("---")
            print(f"Average sentiment for {results['company']}: {results['average_sentiment']:.2f}")
            print(f"Most recent daily price change for {results['ticker']}: {results['most_recent_price_change']}")
            print(f"Market Signal for {results['company']}: {results['market_signal']}")
    
